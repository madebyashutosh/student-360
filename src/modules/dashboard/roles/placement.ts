import type { Actor } from "@/lib/permissions/types";
import {
  PLACEMENT_STATUS_LABELS,
  VERIFICATION_LABELS,
  countPendingReviews,
  getPlacementDashboardExtras,
  getPlacementOverview,
  listPlacements,
  placementListSchema,
} from "@/modules/placements";
import type { ActionItem, BarRow, ListItem, Metric, RoleBuild, Widget } from "../shared";
import { guard, pct, plural, shortDate } from "../util";

const dateOf = (d: Date): string => d.toISOString().slice(0, 10);

/** Placement staff: placement records only, scoped by the placements services. Package (CTC) values are never read here. */
export async function buildPlacement(actor: Actor): Promise<RoleBuild> {
  const [overview, extras, pendingCount, pending, recent] = await Promise.all([
    guard(() => getPlacementOverview(actor, {})),
    guard(() => getPlacementDashboardExtras(actor)),
    guard(() => countPendingReviews(actor)),
    guard(() => listPlacements(actor, placementListSchema.parse({ verificationStatus: "PENDING", pageSize: 6 }))),
    guard(() => listPlacements(actor, placementListSchema.parse({ pageSize: 6 }))),
  ]);

  const metrics: Metric[] = [];
  const actions: ActionItem[] = [];
  const widgets: Widget[] = [];
  const notices: NonNullable<RoleBuild["notices"]> = [];

  const eligible = extras?.batches.reduce((n, b) => n + b.students, 0) ?? 0;
  if (overview)
    metrics.push({
      key: "placed",
      label: "Placed students",
      value: String(overview.placedStudents),
      context: eligible ? `${pct((overview.placedStudents / eligible) * 100, 0)} of ${eligible} active and graduated students` : `${overview.totalRecords} offer records`,
      href: "/placements/records",
    });
  if (extras && eligible)
    metrics.push({ key: "unplaced", label: "Not yet placed", value: String(Math.max(eligible - extras.batches.reduce((n, b) => n + b.placed, 0), 0)), context: "Active and graduated students without a placed offer", href: "/placements" });
  const pendingTotal = pendingCount ?? overview?.pendingRecords ?? null;
  const corrections = overview?.verification.find((v) => v.status === "CORRECTION_REQUESTED")?.count ?? 0;
  if (pendingTotal !== null)
    metrics.push({ key: "pending", label: "Pending verification", value: String(pendingTotal), context: `${corrections} awaiting correction`, href: "/placements/records?verificationStatus=PENDING", tone: pendingTotal > 0 ? "warning" : "success" });
  const incomplete = extras ? extras.placedWithoutDocument + extras.joinedWithoutJoiningYear : null;
  if (incomplete !== null)
    metrics.push({ key: "incomplete", label: "Incomplete records", value: String(incomplete), context: `${extras?.placedWithoutDocument ?? 0} without offer document · ${extras?.joinedWithoutJoiningYear ?? 0} joined without year`, href: "/placements/records", tone: incomplete > 0 ? "warning" : "success" });

  if (pendingTotal !== null && pendingTotal > 0)
    actions.push({ key: "verify-placements", title: "Verify placement records", detail: "Offer records awaiting a decision", count: pendingTotal, priority: 1, href: "/placements/records?verificationStatus=PENDING", cta: "Review records" });
  if (corrections > 0)
    actions.push({ key: "placement-corrections", title: "Corrections requested", detail: "Records returned for correction", count: corrections, priority: 2, href: "/placements/records?verificationStatus=CORRECTION_REQUESTED", cta: "Follow up" });
  if (extras?.placedWithoutDocument)
    actions.push({ key: "missing-documents", title: "Add offer documents", detail: "Placed records with no supporting document", count: extras.placedWithoutDocument, priority: 3, href: "/placements/records", cta: "Open records" });
  if (extras?.joinedWithoutJoiningYear) {
    actions.push({ key: "missing-joining-year", title: "Add joining year", detail: "Joined records without a joining year", count: extras.joinedWithoutJoiningYear, priority: 3, href: "/placements/records?status=JOINED", cta: "Update records" });
    notices.push({ tone: "warning", text: `${plural(extras.joinedWithoutJoiningYear, "joined record")} have no joining year.`, href: "/placements/records?status=JOINED" });
  }

  if (overview) {
    widgets.push({
      key: "status-distribution",
      title: "Placement status",
      description: `${overview.totalRecords} offer records`,
      href: "/placements",
      body: { kind: "bars", empty: "No placement records yet.", rows: overview.byStatus.filter((s) => s.count > 0).map((s): BarRow => ({ key: s.status, label: PLACEMENT_STATUS_LABELS[s.status], value: s.count })) },
    });
    widgets.push({
      key: "top-companies",
      title: "Top recruiting companies",
      description: "Placed students by company",
      href: "/placements",
      body: { kind: "bars", empty: "No offers yet.", rows: overview.byCompany.slice(0, 6).map((c): BarRow => ({ key: c.key, label: c.label, value: c.students, hint: `${c.records} offers` })) },
    });
  }
  if (extras)
    widgets.push({
      key: "batch-placement",
      title: "Batch-wise placement",
      description: "Active and graduated students with a placed offer",
      href: "/placements",
      width: "full",
      body: {
        kind: "table",
        empty: "No student batches.",
        columns: [
          { key: "batch", label: "Batch", sortable: true },
          { key: "students", label: "Students", align: "right", sortable: true },
          { key: "placed", label: "Placed", align: "right", sortable: true },
          { key: "rate", label: "Placement rate", align: "right", sortable: true },
        ],
        rows: extras.batches.map((b) => ({
          id: String(b.admissionYear),
          href: `/placements/records?admissionYear=${b.admissionYear}`,
          cells: { batch: { text: `Batch ${b.admissionYear}`, sort: b.admissionYear }, students: b.students, placed: b.placed, rate: { text: b.students ? pct((b.placed / b.students) * 100, 0) : "—", sort: b.students ? b.placed / b.students : 0 } },
        })),
      },
    });
  if (pending)
    widgets.push({
      key: "pending-verification",
      title: "Awaiting verification",
      href: "/placements/records?verificationStatus=PENDING",
      body: {
        kind: "list",
        empty: "No placement records are waiting for verification.",
        items: pending.items.map((p): ListItem => ({ id: p.id, title: `${p.companyName} · ${p.designation}`, subtitle: p.student.name, meta: `Offer ${p.offerYear}`, badge: { label: VERIFICATION_LABELS[p.verificationStatus], tone: "warning" }, href: `/placements/records/${p.id}` })),
      },
    });
  if (recent)
    widgets.push({
      key: "recent-records",
      title: "Recent placement records",
      href: "/placements/records",
      body: {
        kind: "list",
        empty: "No placement records yet.",
        items: recent.items.map((p): ListItem => ({
          id: p.id,
          title: `${p.companyName} · ${p.designation}`,
          subtitle: `${p.student.name} · ${PLACEMENT_STATUS_LABELS[p.status]}`,
          meta: shortDate(dateOf(p.updatedAt)),
          badge: { label: VERIFICATION_LABELS[p.verificationStatus], tone: p.verificationStatus === "VERIFIED" ? "success" : p.verificationStatus === "REJECTED" ? "error" : "warning" },
          href: `/placements/records/${p.id}`,
        })),
      },
    });

  return {
    context: ["Placement records", ...(overview ? [`${overview.scopeLabel}`] : [])],
    metrics,
    actions,
    quickActions: [
      { key: "add", label: "Add placement outcome", href: "/placements/new", icon: "briefcase" },
      { key: "verify", label: "Verify documentation", href: "/placements/records?verificationStatus=PENDING", icon: "shield-check" },
      { key: "update", label: "Update placement records", href: "/placements/records", icon: "file-text" },
      { key: "reports", label: "View reports", href: "/placements", icon: "bar-chart" },
    ],
    widgets,
    notices,
  };
}
