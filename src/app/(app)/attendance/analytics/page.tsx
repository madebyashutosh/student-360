import type { Metadata } from "next";
import { AnalyticsFilters } from "@/components/attendance/analytics/analytics-filters";
import { AnalyticsView } from "@/components/attendance/analytics/analytics-view";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { analyticsQuerySchema, getAttendanceAnalytics, STATUS_LABELS, type AnalyticsQuery } from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance analytics · Student 360" };

const SCOPE_TEXT = {
  ALL: "Across the whole institution.",
  DEPARTMENT: "For the departments you are responsible for.",
  TEACHER: "For the subjects and sections you teach.",
  MENTOR: "For the students you mentor.",
} as const;

export default async function AttendanceAnalyticsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  const raw = await searchParams;
  // An invalid value is dropped rather than failing the page; the server still validates everything it receives.
  const parsed = analyticsQuerySchema.safeParse(Object.fromEntries(Object.entries(raw).filter(([, v]) => v)));
  const query: AnalyticsQuery = parsed.success ? parsed.data : {};
  const data = await getAttendanceAnalytics(actor, query);
  return (
    <>
      <PageHeader title="Attendance analytics" description={`${SCOPE_TEXT[data.scope]} Based on submitted attendance only.`} breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Analytics" }]} />
      <AnalyticsFilters options={data.options} threshold={data.threshold.value} />
      <AnalyticsView data={data} statusLabel={query.status ? STATUS_LABELS[query.status] : null} />
    </>
  );
}
