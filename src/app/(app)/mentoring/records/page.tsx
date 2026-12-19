import type { Metadata } from "next";
import Link from "next/link";
import { MessageSquare } from "lucide-react";
import { StudentCell } from "@/components/mentoring/mentoring-ui";
import { SessionDialog } from "@/components/mentoring/session-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { MEETING_TYPE_LABELS, holdsPermission, listSessions, sessionListSchema } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Mentoring Records · Student 360" };

export default async function RecordsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  if (!holdsPermission(actor, "mentoring:read")) return denyAccess();
  const raw = await searchParams;
  const [list, canCreate] = await Promise.all([listSessions(actor, sessionListSchema.parse(raw)), canAccessModule(actor, "mentoring", "CREATE")]);
  const canRecord = canCreate && holdsPermission(actor, "mentoring:write");

  return (
    <>
      <PageHeader
        title="Mentoring records"
        description="Mentoring sessions and general observations for students you are responsible for. Confidential notes are shown only when you open a record and are cleared to read them."
        breadcrumbs={[{ label: "Mentoring & Support", href: "/mentoring" }, { label: "Mentoring records" }]}
        actions={canRecord ? <SessionDialog canConfidential={holdsPermission(actor, "mentoring:confidential")} /> : undefined}
      />
      <UrlFilters filters={[]} searchLabel="Search student or summary" />
      {list.total === 0 ? (
        <EmptyState icon={MessageSquare} title="No mentoring records yet" description={raw.q ? "No records match this search." : "Recorded sessions appear here, newest first."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Date</TableHead><TableHead>Student</TableHead><TableHead className="hidden sm:table-cell">Type</TableHead><TableHead>Summary</TableHead><TableHead className="hidden md:table-cell">Mentor</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="whitespace-nowrap"><Link href={`/mentoring/records/${s.id}`} className="font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{formatDate(s.meetingDate)}</Link></TableCell>
                  <TableCell className="max-w-52"><StudentCell student={s.student} /></TableCell>
                  <TableCell className="hidden sm:table-cell">{MEETING_TYPE_LABELS[s.meetingType]}</TableCell>
                  <TableCell className="max-w-80 truncate text-muted-foreground">{s.summary}</TableCell>
                  <TableCell className="hidden md:table-cell">{s.mentor.name}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/mentoring/records" params={raw} />
        </div>
      )}
    </>
  );
}
