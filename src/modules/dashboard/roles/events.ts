import type { Actor } from "@/lib/permissions/types";
import {
  ACHIEVEMENT_CATEGORY_LABELS,
  EVENT_CATEGORY_LABELS,
  VERIFICATION_STATUS_LABELS,
  achievementListSchema,
  countOpenReviews,
  getEventsDashboard,
  listAchievements,
  listParticipation,
  listUpcomingEvents,
  listVerificationQueue,
  participationListSchema,
  queueQuerySchema,
} from "@/modules/events";
import type { ActionItem, BarRow, CalendarEntry, ListItem, Metric, RoleBuild, Widget } from "../shared";
import { addDaysIso, guard, plural, shortDate, todayIso } from "../util";

const dateOf = (d: Date): string => d.toISOString().slice(0, 10);

/** Events coordinator: events, participation and achievements, scoped by the events services. */
export async function buildEvents(actor: Actor): Promise<RoleBuild> {
  const today = todayIso();
  const [dashboard, upcoming, openReviews, queue, recent, participation] = await Promise.all([
    guard(() => getEventsDashboard(actor, {})),
    guard(() => listUpcomingEvents(actor, 30)),
    guard(() => countOpenReviews(actor)),
    guard(() => listVerificationQueue(actor, queueQuerySchema.parse({ pageSize: 6 }))),
    guard(() => listAchievements(actor, achievementListSchema.parse({ pageSize: 6 }))),
    guard(() => listParticipation(actor, participationListSchema.parse({ pageSize: 6 }))),
  ]);

  const metrics: Metric[] = [];
  const actions: ActionItem[] = [];
  const widgets: Widget[] = [];

  if (upcoming)
    metrics.push({
      key: "upcoming",
      label: "Upcoming and ongoing events",
      value: String(upcoming.length),
      context: upcoming[0] ? `${upcoming[0].status === "ONGOING" ? "Ongoing" : "Next"}: ${upcoming[0].name}, ${shortDate(dateOf(upcoming[0].startDate))}` : "None scheduled",
      href: "/events/list",
    });
  if (dashboard) {
    metrics.push({ key: "conducted", label: "Events conducted", value: String(dashboard.eventsConducted), context: "All time · cancelled excluded", href: "/events/dashboard" });
    metrics.push({ key: "participation", label: "Participation records", value: String(dashboard.participationRecords), context: "Approved records", href: "/events/participation" });
  }
  const pending = openReviews ?? dashboard?.pendingVerifications ?? null;
  if (pending !== null)
    metrics.push({ key: "pending", label: "Pending verification", value: String(pending), context: `${dashboard?.verifiedAchievements ?? 0} achievements verified so far`, href: "/events/queue", tone: pending > 0 ? "warning" : "success" });

  if (pending !== null && pending > 0) {
    const oldest = queue?.items.length ? dateOf(queue.items[0].updatedAt) : undefined;
    actions.push({ key: "verify-achievements", title: "Verify achievement submissions", detail: oldest ? `Oldest waiting since ${shortDate(oldest)}` : "Student submissions awaiting a decision", count: pending, due: oldest, overdue: oldest ? oldest < addDaysIso(today, -7) : false, priority: 1, href: "/events/queue", cta: "Open queue" });
  }
  const corrections = recent?.items.filter((a) => a.status === "CORRECTION_REQUESTED").length ?? 0;
  if (corrections > 0) actions.push({ key: "awaiting-correction", title: "Achievements awaiting student correction", count: corrections, priority: 3, href: "/events/achievements?status=CORRECTION_REQUESTED", cta: "Follow up" });

  if (upcoming) {
    const month = today.slice(0, 7);
    const entries: CalendarEntry[] = upcoming.flatMap((e) => {
      const days: CalendarEntry[] = [];
      const end = dateOf(e.endDate);
      for (let d = dateOf(e.startDate), n = 0; d <= end && n < 14; d = addDaysIso(d, 1), n++)
        days.push({ date: d, id: `${e.id}:${d}`, title: e.name, subtitle: `${EVENT_CATEGORY_LABELS[e.category]}${e.venue ? ` · ${e.venue}` : ""}`, badge: { label: e.status === "ONGOING" ? "Ongoing" : "Upcoming", tone: e.status === "ONGOING" ? "warning" : "info" }, href: `/events/list/${e.id}` });
      return days;
    });
    widgets.push({ key: "event-calendar", title: "Event calendar", description: "Ongoing and upcoming events", href: "/events/list", body: { kind: "calendar", month, entries, empty: "No upcoming events." } });
    widgets.push({
      key: "upcoming-events",
      title: "Upcoming events",
      href: "/events/list",
      body: {
        kind: "list",
        empty: "No events scheduled.",
        items: upcoming.slice(0, 6).map((e): ListItem => ({
          id: e.id,
          title: e.name,
          subtitle: `${EVENT_CATEGORY_LABELS[e.category]} · ${e.organizer}`,
          meta: dateOf(e.startDate) === dateOf(e.endDate) ? shortDate(dateOf(e.startDate)) : `${shortDate(dateOf(e.startDate))} – ${shortDate(dateOf(e.endDate))}`,
          badge: e.status === "ONGOING" ? { label: "Ongoing", tone: "warning" } : undefined,
          href: `/events/list/${e.id}`,
        })),
      },
    });
  }

  if (queue)
    widgets.push({
      key: "verification-queue",
      title: "Awaiting verification",
      description: "Oldest first",
      href: "/events/queue",
      body: {
        kind: "list",
        empty: "No submissions are waiting for verification.",
        items: queue.items.map((a): ListItem => ({ id: a.id, title: a.title, subtitle: `${a.student.name}${a.student.institutionalId ? ` · ${a.student.institutionalId}` : ""}`, meta: shortDate(dateOf(a.updatedAt)), badge: { label: VERIFICATION_STATUS_LABELS[a.status], tone: "warning" }, href: `/events/achievements/${a.id}` })),
      },
    });

  if (dashboard) {
    widgets.push({
      key: "participation-by-category",
      title: "Verified achievements by category",
      href: "/events/dashboard",
      body: { kind: "bars", empty: "No verified achievements yet.", rows: dashboard.byCategory.filter((c) => c.count > 0).map((c): BarRow => ({ key: c.key, label: c.label, value: c.count })) },
    });
    widgets.push({
      key: "participation-by-department",
      title: "Participation by department",
      description: "Approved participation records",
      href: "/events/dashboard",
      body: { kind: "bars", empty: "No participation yet.", rows: dashboard.byDepartment.map((d): BarRow => ({ key: d.key, label: d.label, value: d.participations, hint: `${d.students} students` })) },
    });
    widgets.push({
      key: "top-students",
      title: "Most active students",
      href: "/events/dashboard",
      body: {
        kind: "list",
        empty: "No student activity yet.",
        items: dashboard.topStudents.slice(0, 5).map((t): ListItem => ({ id: t.student.id, title: t.student.name, subtitle: t.student.department ?? undefined, meta: `${t.participations} events · ${t.verifiedAchievements} achievements` })),
      },
    });
  }

  if (recent)
    widgets.push({
      key: "recent-submissions",
      title: "Recent achievement records",
      href: "/events/achievements",
      body: {
        kind: "list",
        empty: "No achievements recorded yet.",
        items: recent.items.map((a): ListItem => ({
          id: a.id,
          title: a.title,
          subtitle: `${a.student.name} · ${ACHIEVEMENT_CATEGORY_LABELS[a.category]}`,
          meta: shortDate(dateOf(a.achievementDate)),
          badge: { label: VERIFICATION_STATUS_LABELS[a.status], tone: a.status === "APPROVED" ? "success" : a.status === "REJECTED" ? "error" : a.status === "CORRECTION_REQUESTED" ? "warning" : "info" },
          href: `/events/achievements/${a.id}`,
        })),
      },
    });

  if (participation)
    widgets.push({
      key: "recent-participation",
      title: "Recent participation",
      href: "/events/participation",
      body: {
        kind: "list",
        empty: "No participation recorded yet.",
        items: participation.items.map((p): ListItem => ({ id: p.id, title: p.student.name, subtitle: p.event.name, meta: shortDate(dateOf(p.participationDate)), href: "/events/participation" })),
      },
    });

  return {
    context: ["Events and achievements", plural(upcoming?.length ?? 0, "upcoming event")],
    metrics,
    actions,
    quickActions: [
      { key: "participation", label: "Add participation", href: "/events/participation", icon: "plus" },
      { key: "events", label: "Manage events", href: "/events/list", icon: "calendar" },
      { key: "verify", label: "Verify achievements", href: "/events/queue", icon: "shield-check" },
    ],
    widgets,
  };
}
