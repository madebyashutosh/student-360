import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Users } from "lucide-react";
import { FollowUpBadge, Panel, StudentCell } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { requireModulePage } from "@/modules/access";
import { dashboardFilterSchema, getMentoringDashboard, getMentoringOptions, holdsPermission, listFollowUps, listMentoringStudents, type BreakdownRow } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Mentoring & Support · Student 360" };

function Breakdown({ title, rows, first }: { title: string; rows: BreakdownRow[]; first: string }) {
  return (
    <Panel title={title}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{first}</TableHead>
            <TableHead className="text-right">Students</TableHead>
            <TableHead className="text-right">With mentor</TableHead>
            <TableHead className="text-right">Open interventions</TableHead>
            <TableHead className="text-right">Overdue follow-ups</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="max-w-56 truncate">{r.label}</TableCell>
              <TableCell className="text-right tabular-nums">{r.students}</TableCell>
              <TableCell className="text-right tabular-nums">{r.withMentor}</TableCell>
              <TableCell className="text-right tabular-nums">{r.openInterventions}</TableCell>
              <TableCell className="text-right tabular-nums">{r.overdueFollowUps}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No data</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Panel>
  );
}

export default async function MentoringOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  if (!holdsPermission(actor, "mentoring:read")) redirect("/mentoring/interventions");
  const filters = dashboardFilterSchema.parse(await searchParams);
  const [dash, options, attention, upcoming] = await Promise.all([
    getMentoringDashboard(actor, filters),
    getMentoringOptions(actor),
    listMentoringStudents(actor, { page: 1, pageSize: 5, attention: "needs", sort: "followUps", order: "desc" }),
    listFollowUps(actor, { page: 1, pageSize: 6, view: "open" }),
  ]);

  const stats = [
    { label: "Students with a mentor", value: dash.studentsWithMentor, hint: `of ${dash.studentsInScope.toLocaleString()} active students` },
    { label: "Without a mentor", value: dash.studentsWithoutMentor, hint: "Active students" },
    { label: "Active mentors", value: dash.activeMentors, hint: dash.scopeLabel },
    { label: "Mentoring sessions", value: dash.totalSessions, hint: "Recorded in total" },
    { label: "Students with open interventions", value: dash.studentsWithOpenInterventions, hint: "Open, in progress or follow-up" },
    { label: "Pending follow-ups", value: dash.pendingFollowUps, hint: "Not yet completed" },
    { label: "Overdue follow-ups", value: dash.overdueFollowUps, hint: "Past their due date" },
    { label: "Resolved interventions", value: dash.resolvedInterventions, hint: "Resolved or closed" },
  ];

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
      <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-4 [&>div]:min-w-0">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-3">
            <dt className="truncate text-xs text-muted-foreground">{s.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{s.value.toLocaleString()}</dd>
            <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
          </div>
        ))}
      </dl>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Students requiring attention" actions={<Link href="/mentoring/my-students?attention=needs" className="text-xs text-informational hover:underline">View all</Link>}>
          {attention.items.length === 0 ? (
            <div className="p-4"><EmptyState icon={Users} title="Nobody needs attention right now" description="Students appear here when a follow-up is overdue or a high-priority intervention is open." /></div>
          ) : (
            <ul className="divide-y">
              {attention.items.map((r) => (
                <li key={r.student.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <StudentCell student={r.student} />
                  <span className="shrink-0 text-xs text-muted-foreground">{r.overdueFollowUps} overdue · {r.highPriorityInterventions} high priority</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Next follow-ups" actions={<Link href="/mentoring/follow-ups" className="text-xs text-informational hover:underline">View all</Link>}>
          {upcoming.items.length === 0 ? (
            <div className="p-4"><EmptyState icon={Users} title="No pending follow-ups" description="Follow-ups scheduled from sessions and interventions appear here." /></div>
          ) : (
            <ul className="divide-y">
              {upcoming.items.map((f) => (
                <li key={f.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <StudentCell student={f.student} />
                    <p className="truncate text-xs text-muted-foreground">{f.note}</p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1"><FollowUpBadge state={f.state} /><span className="text-xs text-muted-foreground">{formatDate(f.dueDate)}</span></div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Breakdown title="Department-wise" rows={dash.byDepartment} first="Department" />
        <Breakdown title="Batch-wise" rows={dash.byBatch} first="Batch" />
      </div>
    </>
  );
}
