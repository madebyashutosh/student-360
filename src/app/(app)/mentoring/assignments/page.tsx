import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { AssignmentManager, type AssignmentRow } from "@/components/mentoring/assignment-manager";
import { studentContext } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate } from "@/lib/utils";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { assignmentListSchema, getMentoringOptions, holdsPermission, listAssignments, listUnassignedStudents } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Mentor Assignments · Student 360" };

const VIEWS = [
  { id: "active", label: "Assigned" },
  { id: "unassigned", label: "Without a mentor" },
  { id: "history", label: "Assignment history" },
] as const;

export default async function AssignmentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  if (!holdsPermission(actor, "mentoring:read")) return denyAccess();
  const raw = await searchParams;
  const query = assignmentListSchema.parse(raw);
  const [options, manage] = await Promise.all([getMentoringOptions(actor), canAccessModule(actor, "mentoring", "MANAGE")]);
  const canManage = manage && holdsPermission(actor, "mentoring:assign");

  const unassigned = query.view === "unassigned" ? await listUnassignedStudents(actor, query) : null;
  const assigned = unassigned ? null : await listAssignments(actor, query);
  const page = unassigned ?? assigned!;

  const rows: AssignmentRow[] = unassigned
    ? unassigned.items.map((s) => ({ studentId: s.id, name: s.name, institutionalId: s.institutionalId, context: studentContext(s), mentorId: null, mentorName: null, since: null }))
    : assigned!.items.map((a) => ({ studentId: a.student.id, name: a.student.name, institutionalId: a.student.institutionalId, context: studentContext(a.student), mentorId: a.mentor.id, mentorName: a.mentor.name, since: a.assignedAt.toISOString() }));

  return (
    <>
      <PageHeader title="Mentor assignments" description="Assign mentors to students, move students between mentors and review who mentored whom. A student has one active mentor; earlier assignments are kept." breadcrumbs={[{ label: "Mentoring & Support", href: "/mentoring" }, { label: "Mentor assignments" }]} />
      <nav aria-label="Assignment views" className="flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)]">
        {VIEWS.map((v) => (
          <Link key={v.id} href={`/mentoring/assignments?view=${v.id}`} aria-current={query.view === v.id ? "page" : undefined} className={cn("shrink-0 border-b-2 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring", query.view === v.id ? "border-informational text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
            {v.label}
          </Link>
        ))}
      </nav>
      <UrlFilters
        searchLabel="Search name or ID"
        filters={[
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
          ...(query.view === "unassigned" ? [] : [{ key: "mentorId", label: "Mentor", all: "All mentors", options: options.mentors.map((m) => ({ value: m.id, label: m.name })), width: "w-48" }]),
        ]}
      />
      <div className="rounded-lg border bg-card">
        {query.view === "history" ? (
          assigned!.items.length === 0 ? (
            <div className="p-4"><EmptyState icon={History} title="No assignment history" description="Assignments and reassignments appear here." /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow><TableHead>Student</TableHead><TableHead>Mentor</TableHead><TableHead>Assigned</TableHead><TableHead>Ended</TableHead><TableHead className="hidden md:table-cell">Reason</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {assigned!.items.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="max-w-48"><Link href={`/students/${a.student.id}?tab=mentoring`} className="block truncate font-medium hover:underline">{a.student.name}</Link><span className="font-mono text-xs text-muted-foreground">{a.student.institutionalId}</span></TableCell>
                    <TableCell>{a.mentor.name}</TableCell>
                    <TableCell>{formatDate(a.assignedAt)}<span className="block text-xs text-muted-foreground">{a.assignedBy ? `by ${a.assignedBy.name}` : ""}</span></TableCell>
                    <TableCell>{a.endedAt ? formatDate(a.endedAt) : <span className="text-success">Current</span>}</TableCell>
                    <TableCell className="hidden max-w-64 truncate text-muted-foreground md:table-cell">{a.endReason ?? a.reason ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )
        ) : (
          <AssignmentManager rows={rows} mentors={options.mentors} canManage={canManage} />
        )}
        <Pager page={page.page} pageCount={page.pageCount} total={page.total} pathname="/mentoring/assignments" params={raw} />
      </div>
    </>
  );
}
