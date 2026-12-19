import type { Metadata } from "next";
import { Briefcase } from "lucide-react";
import { BreakdownTable, StatusBreakdown } from "@/components/placements/overview-tables";
import { PlacementStatusBadge, StatGrid, VerificationBadge } from "@/components/placements/placements-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { PLACEMENT_STATUS_LABELS, VERIFICATION_LABELS, getPlacementOptions, getPlacementOverview, overviewFilterSchema } from "@/modules/placements";
import { requireOverviewPage } from "./guards";

export const metadata: Metadata = { title: "Placement overview · Student 360" };

export default async function PlacementOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireOverviewPage();
  const raw = await searchParams;
  const parsed = overviewFilterSchema.safeParse(raw);
  const filter = parsed.success ? parsed.data : {};
  const [o, options] = await Promise.all([getPlacementOverview(actor, filter), getPlacementOptions(actor)]);
  const filtered = Object.values(filter).some(Boolean);

  return (
    <>
      <PageHeader
        title="Placement overview"
        description={`Institutional placement outcomes. Scope: ${o.scopeLabel.toLowerCase()}. A placement record is one offer; a placed student holds at least one offer that is not declined, withdrawn or rejected, so several offers never inflate that count.`}
        breadcrumbs={[{ label: "Placement Records" }, { label: "Overview" }]}
      />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "offerYear", label: "Offer year", all: "All offer years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-40" },
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
        ]}
      />
      {o.totalRecords === 0 ? (
        <EmptyState icon={Briefcase} title={filtered ? "No placement records match these filters" : "No placement records yet"} description={filtered ? "Clear a filter to see more." : "Records appear here once placement staff add them."} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Placement records", value: o.totalRecords, hint: "Every offer recorded" },
              { label: "Unique placed students", value: o.placedStudents, hint: "Students with at least one live offer" },
              { label: "Verified records", value: o.verifiedRecords },
              { label: "Pending verification", value: o.pendingRecords },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <BreakdownTable title="By offer year" label="Offer year" rows={o.byYear} />
            <BreakdownTable title="By department" label="Department" rows={o.byDepartment} />
            <BreakdownTable title="Company-wise distribution" label="Company" rows={o.byCompany} limit={15} />
            <div className="space-y-4">
              <StatusBreakdown title="Verification status" rows={o.verification.map((v) => ({ label: VERIFICATION_LABELS[v.status], count: v.count, badge: <VerificationBadge status={v.status} /> }))} />
              <StatusBreakdown title="Placement status" rows={o.byStatus.map((s) => ({ label: PLACEMENT_STATUS_LABELS[s.status], count: s.count, badge: <PlacementStatusBadge status={s.status} /> }))} />
            </div>
          </div>
        </>
      )}
    </>
  );
}
