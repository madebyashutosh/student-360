import type { Metadata } from "next";
import { Rise } from "@/components/academic-operations/overview/motion";
import { CategoryPanel, KpiRow, ParticipationTable, QueueNotice, TopStudentsPanel } from "@/components/events/dashboard/dashboard-panels";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { dashboardFilterSchema, getEventsDashboard, getEventsOptions } from "@/modules/events";
import { requireStaffPage } from "./guards";

export const metadata: Metadata = { title: "Events & Achievements · Student 360" };

export default async function EventsOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireStaffPage();
  const filter = dashboardFilterSchema.parse(await searchParams);
  const [dash, options] = await Promise.all([getEventsDashboard(actor, filter), getEventsOptions(actor)]);

  return (
    <>
      <PageHeader title="Events & Achievements" description={`Participation and verified achievements. Showing: ${dash.scopeLabel.toLowerCase()}. Figures count verified records only.`} breadcrumbs={[{ label: "Events & Achievements" }]} />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-56" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-40" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: options.academicYears.map((y) => ({ value: y, label: y })), width: "w-44" },
        ]}
      />
      <Rise index={0}><KpiRow d={dash} /></Rise>
      <QueueNotice pending={dash.pendingVerifications} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Rise index={1}><ParticipationTable title="Department-wise participation" first="Department" rows={dash.byDepartment} /></Rise>
        <Rise index={2}><ParticipationTable title="Batch-wise participation" first="Batch" rows={dash.byBatch} /></Rise>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Rise index={3}><CategoryPanel d={dash} /></Rise>
        <Rise index={4}><TopStudentsPanel d={dash} /></Rise>
      </div>
    </>
  );
}
