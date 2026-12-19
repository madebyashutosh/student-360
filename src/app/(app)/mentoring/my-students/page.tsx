import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { SessionDialog } from "@/components/mentoring/session-dialog";
import { StudentCell, studentContext } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { StatusBadge } from "@/components/shared/status-badge";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getMentoringOptions, holdsPermission, listMentoringStudents, myStudentsSchema } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Students · Mentoring · Student 360" };

export default async function MyStudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  const raw = await searchParams;
  const parsed = myStudentsSchema.parse({ ...raw, order: raw.order ?? (raw.sort && raw.sort !== "name" && raw.sort !== "institutionalId" ? "desc" : "asc") });
  const [list, options, canCreate] = await Promise.all([listMentoringStudents(actor, parsed), getMentoringOptions(actor), canAccessModule(actor, "mentoring", "CREATE")]);
  const mentorOnly = actor.roles.includes("MENTOR") && !holdsPermission(actor, "mentoring:assign") && !actor.roles.includes("HOD_DEAN");
  const canRecord = canCreate && holdsPermission(actor, "mentoring:write");

  return (
    <>
      <PageHeader
        title={mentorOnly ? "My students" : "Students"}
        description={mentorOnly ? "Students assigned to you, with their latest mentoring activity and what needs attention." : "Students in your scope with their mentor and mentoring activity."}
        breadcrumbs={[{ label: "Mentoring & Support", href: "/mentoring" }, { label: mentorOnly ? "My students" : "Students" }]}
        actions={canRecord ? <SessionDialog canConfidential={holdsPermission(actor, "mentoring:confidential")} /> : undefined}
      />
      <p className="text-sm text-muted-foreground"><span className="font-semibold text-foreground tabular-nums">{list.total.toLocaleString()}</span> {mentorOnly ? "assigned students" : "students match"}{list.truncated ? " (showing the first 5,000; narrow the filters)" : ""}</p>
      <UrlFilters
        searchLabel="Search name or ID"
        filters={[
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
          ...(mentorOnly ? [] : [{ key: "mentorId", label: "Mentor", all: "All mentors", options: options.mentors.map((m) => ({ value: m.id, label: m.name })), width: "w-48" }]),
          { key: "attention", label: "Attention", all: "All students", options: [{ value: "needs", label: "Needs attention" }], width: "w-44" },
          { key: "sort", label: "Sort by", all: "Sort: name", options: [{ value: "institutionalId", label: "Institutional ID" }, { value: "latest", label: "Latest interaction" }, { value: "followUps", label: "Follow-ups" }, { value: "interventions", label: "Interventions" }], width: "w-44" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={Users} title={mentorOnly ? "No students assigned to you yet" : "No students match"} description={mentorOnly ? "An administrator assigns students to mentors. They will appear here once assigned." : "Adjust the filters or search."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead className="hidden lg:table-cell">Department · batch · semester</TableHead>
                {!mentorOnly && <TableHead className="hidden md:table-cell">Mentor</TableHead>}
                <TableHead>Latest interaction</TableHead>
                <TableHead className="text-right">Follow-ups</TableHead>
                <TableHead className="text-right">Open interventions</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((r) => (
                <TableRow key={r.student.id}>
                  <TableCell className="max-w-56"><StudentCell student={r.student} /></TableCell>
                  <TableCell className="hidden max-w-60 truncate text-muted-foreground lg:table-cell">{studentContext(r.student)}</TableCell>
                  {!mentorOnly && <TableCell className="hidden md:table-cell">{r.mentor?.name ?? <span className="text-muted-foreground">Not assigned</span>}</TableCell>}
                  <TableCell>{r.latestSessionOn ? formatDate(r.latestSessionOn) : <span className="text-muted-foreground">No sessions yet</span>}<span className="block text-xs text-muted-foreground">{r.sessions} session{r.sessions === 1 ? "" : "s"}</span></TableCell>
                  <TableCell className="text-right tabular-nums">{r.pendingFollowUps}{r.overdueFollowUps > 0 && <span className="block text-xs text-destructive">{r.overdueFollowUps} overdue</span>}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.openInterventions}{r.highPriorityInterventions > 0 && <span className="block text-xs text-destructive">{r.highPriorityInterventions} high</span>}</TableCell>
                  <TableCell>{r.needsAttention ? <StatusBadge status="warning">Needs attention</StatusBadge> : <StatusBadge status="success">On track</StatusBadge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/mentoring/my-students" params={raw} />
        </div>
      )}
      <p className="text-xs text-muted-foreground">A student needs attention when a follow-up is overdue or a high-priority intervention is open. Open a student for their full mentoring history. <Link href="/mentoring/records" className="underline">Browse all records</Link>.</p>
    </>
  );
}
