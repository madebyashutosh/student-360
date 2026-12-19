import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { AddFollowUpDialog, FollowUpActions } from "@/components/mentoring/follow-up-dialogs";
import { FollowUpBadge, StudentCell } from "@/components/mentoring/mentoring-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn, formatDate } from "@/lib/utils";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { followUpListSchema, holdsPermission, listFollowUps } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Follow-ups · Student 360" };

const VIEWS = [
  { id: "open", label: "Pending" },
  { id: "overdue", label: "Overdue" },
  { id: "completed", label: "Completed" },
  { id: "all", label: "All" },
] as const;

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  if (!holdsPermission(actor, "mentoring:read")) return denyAccess();
  const raw = await searchParams;
  const query = followUpListSchema.parse(raw);
  const [list, canEdit] = await Promise.all([listFollowUps(actor, query), canAccessModule(actor, "mentoring", "EDIT")]);
  const writable = canEdit && holdsPermission(actor, "mentoring:write");
  const href = (view: string) => `/mentoring/follow-ups?${new URLSearchParams({ ...(raw.q ? { q: raw.q } : {}), view })}`;

  return (
    <>
      <PageHeader
        title="Follow-ups"
        description="Scheduled follow-ups from mentoring sessions and interventions, oldest due date first. Completed follow-ups keep their notes as history."
        breadcrumbs={[{ label: "Mentoring & Support", href: "/mentoring" }, { label: "Follow-ups" }]}
        actions={writable ? <AddFollowUpDialog /> : undefined}
      />
      <nav aria-label="Follow-up views" className="flex gap-1 overflow-x-auto shadow-[inset_0_-1px_0_var(--border)]">
        {VIEWS.map((v) => (
          <Link key={v.id} href={href(v.id)} aria-current={query.view === v.id ? "page" : undefined} className={cn("shrink-0 border-b-2 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring", query.view === v.id ? "border-informational text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>{v.label}</Link>
        ))}
      </nav>
      <UrlFilters filters={[]} searchLabel="Search student" />
      {list.total === 0 ? (
        <EmptyState icon={CalendarCheck} title={query.view === "overdue" ? "Nothing is overdue" : "No follow-ups"} description={query.view === "overdue" ? "Every pending follow-up is on schedule." : "Follow-ups you schedule appear here."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Due</TableHead><TableHead>Student</TableHead><TableHead>Follow-up</TableHead><TableHead>Status</TableHead><TableHead className="hidden md:table-cell">Assigned to</TableHead><TableHead className="w-40" /></TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((f) => (
                <TableRow key={f.id}>
                  <TableCell className="whitespace-nowrap">{formatDate(f.dueDate)}</TableCell>
                  <TableCell className="max-w-48"><StudentCell student={f.student} /></TableCell>
                  <TableCell className="max-w-72">
                    <p className="truncate">{f.note}</p>
                    {f.completionNotes && <p className="truncate text-xs text-muted-foreground">{f.completionNotes}</p>}
                    <p className="text-xs"><Link className="text-informational hover:underline" href={f.sessionId ? `/mentoring/records/${f.sessionId}` : f.interventionId ? `/mentoring/interventions/${f.interventionId}` : `/students/${f.student.id}?tab=mentoring`}>{f.sessionId ? "Linked session" : f.interventionId ? "Linked intervention" : "Student record"}</Link></p>
                  </TableCell>
                  <TableCell><FollowUpBadge state={f.state} /></TableCell>
                  <TableCell className="hidden md:table-cell">{f.assignedTo.name}</TableCell>
                  <TableCell>{writable && <FollowUpActions followUp={f} />}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/mentoring/follow-ups" params={raw} />
        </div>
      )}
    </>
  );
}
