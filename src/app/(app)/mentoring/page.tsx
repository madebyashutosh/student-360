import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { Rise } from "@/components/academic-operations/overview/motion";
import { AttentionList, Breakdown, CoveragePanel, FollowUpList, KpiRow, SupportPanel } from "@/components/mentoring/dashboard/dashboard-panels";
import { Panel } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { requireModulePage } from "@/modules/access";
import { dashboardFilterSchema, getMentoringDashboard, getMentoringOptions, holdsPermission, listFollowUps, listMentoringStudents } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Mentoring & Support · Student 360" };

export default async function MentoringOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  if (!holdsPermission(actor, "mentoring:read")) redirect("/mentoring/interventions");
  const filters = dashboardFilterSchema.parse(await searchParams);
  const [dash, options, attention, upcoming] = await Promise.all([
    getMentoringDashboard(actor, filters),
    getMentoringOptions(actor),
    listMentoringStudents(actor, { page: 1, pageSize: 8, attention: "needs", sort: "followUps", order: "desc", departmentId: filters.departmentId, admissionYear: filters.admissionYear }),
    listFollowUps(actor, { page: 1, pageSize: 8, view: "open" }),
  ]);

  return (
    <>
      <PageHeader title="Mentoring & Support" description={`Mentoring activity, support interventions and follow-ups. Showing: ${dash.scopeLabel.toLowerCase()}.`} breadcrumbs={[{ label: "Mentoring & Support" }]} />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-56" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-40" },
        ]}
      />
      <Rise index={0}><KpiRow d={dash} /></Rise>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Rise index={1}><CoveragePanel d={dash} mentorLoad={options.mentors} /></Rise>
        <Rise index={2}><SupportPanel d={dash} /></Rise>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Rise index={3}>
          <Panel title={`Students requiring attention${attention.total ? ` (${attention.total})` : ""}`} actions={<Link href="/mentoring/my-students?attention=needs" className="text-xs text-informational hover:underline">View all</Link>}>
            {attention.items.length === 0 ? (
              <div className="p-4"><EmptyState icon={Users} title="Nobody needs attention right now" description="Students appear here when a follow-up is overdue or a high-priority intervention is open." /></div>
            ) : (
              <AttentionList rows={attention.items} />
            )}
          </Panel>
        </Rise>
        <Rise index={4}>
          <Panel title={`Next follow-ups${upcoming.total ? ` (${upcoming.total} pending)` : ""}`} actions={<Link href="/mentoring/follow-ups" className="text-xs text-informational hover:underline">View all</Link>}>
            {upcoming.items.length === 0 ? (
              <div className="p-4"><EmptyState icon={Users} title="No pending follow-ups" description="Follow-ups scheduled from sessions and interventions appear here." /></div>
            ) : (
              <FollowUpList items={upcoming.items} />
            )}
          </Panel>
        </Rise>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Rise index={5}><Breakdown title="Department-wise" rows={dash.byDepartment} /></Rise>
        <Rise index={6}><Breakdown title="Batch-wise" rows={dash.byBatch} /></Rise>
      </div>
    </>
  );
}
