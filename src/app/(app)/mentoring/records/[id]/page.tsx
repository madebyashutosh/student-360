import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Lock, Pencil } from "lucide-react";
import { AddFollowUpDialog, FollowUpActions } from "@/components/mentoring/follow-up-dialogs";
import { FollowUpBadge, Panel, StudentCell, TextBlock, studentContext } from "@/components/mentoring/mentoring-ui";
import { SessionDialog } from "@/components/mentoring/session-dialog";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AppError } from "@/lib/errors/app-error";
import { formatDate, formatDateTime } from "@/lib/utils";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { MEETING_TYPE_LABELS, getSession, holdsPermission, listFollowUps, listRevisions } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Mentoring session · Student 360" };

export default async function SessionPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  const { id } = await params;
  const session = await getSession(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!session) notFound();
  const [revisions, followUps, canEdit] = await Promise.all([
    listRevisions(actor, "SESSION", id),
    listFollowUps(actor, { page: 1, pageSize: 100, view: "all", studentId: session.student.id }),
    canAccessModule(actor, "mentoring", "EDIT"),
  ]);
  const linked = followUps.items.filter((f) => f.sessionId === id);
  const writable = canEdit && holdsPermission(actor, "mentoring:write");
  const student = { id: session.student.id, name: session.student.name, institutionalId: session.student.institutionalId };

  return (
    <>
      <PageHeader
        title={`Session on ${formatDate(session.meetingDate)}`}
        description={`${MEETING_TYPE_LABELS[session.meetingType]} · mentor ${session.mentor.name}`}
        breadcrumbs={[{ label: "Mentoring & Support", href: "/mentoring" }, { label: "Records", href: "/mentoring/records" }, { label: formatDate(session.meetingDate) }]}
        actions={writable ? <SessionDialog session={session} canConfidential={holdsPermission(actor, "mentoring:confidential")} trigger={<Button variant="outline"><Pencil /> Edit</Button>} /> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Session">
            <dl className="space-y-3 p-4">
              <TextBlock label="Discussion summary">{session.summary}</TextBlock>
              <TextBlock label="Academic observations">{session.academicObservations}</TextBlock>
              <TextBlock label="General observations">{session.generalObservations}</TextBlock>
              <TextBlock label="Areas needing support">{session.supportNeeds}</TextBlock>
              <TextBlock label="Suggested next steps">{session.nextSteps}</TextBlock>
            </dl>
          </Panel>
          {session.confidentialNotes ? (
            <Alert variant="warning">
              <Lock />
              <AlertTitle>Confidential notes</AlertTitle>
              <AlertDescription><p className="whitespace-pre-wrap text-foreground">{session.confidentialNotes}</p><p className="mt-1 text-xs">Access to these notes is audit-logged.</p></AlertDescription>
            </Alert>
          ) : null}
          <Panel title="Follow-ups" actions={writable ? <AddFollowUpDialog student={student} sessionId={id} /> : undefined}>
            {linked.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No follow-ups are linked to this session.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Due</TableHead><TableHead>Status</TableHead><TableHead>Note</TableHead><TableHead className="w-40" /></TableRow></TableHeader>
                <TableBody>
                  {linked.map((f) => (
                    <TableRow key={f.id}>
                      <TableCell className="whitespace-nowrap">{formatDate(f.dueDate)}</TableCell>
                      <TableCell><FollowUpBadge state={f.state} /></TableCell>
                      <TableCell className="max-w-72"><p className="truncate">{f.note}</p>{f.completionNotes && <p className="truncate text-xs text-muted-foreground">{f.completionNotes}</p>}</TableCell>
                      <TableCell>{writable && <FollowUpActions followUp={f} />}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Student"><div className="space-y-1 p-4"><StudentCell student={session.student} /><p className="text-xs text-muted-foreground">{studentContext(session.student)}</p></div></Panel>
          <Panel title="Record">
            <dl className="space-y-2 p-4 text-sm">
              <div><dt className="text-xs text-muted-foreground">Recorded by</dt><dd>{session.createdBy?.name ?? "—"} · {formatDateTime(session.createdAt)}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Last updated</dt><dd>{formatDateTime(session.updatedAt)}</dd></div>
            </dl>
          </Panel>
          <Panel title={`Earlier versions (${revisions.length})`}>
            {revisions.length === 0 ? <p className="p-4 text-sm text-muted-foreground">This session has not been edited.</p> : (
              <ul className="divide-y">
                {revisions.map((r) => (
                  <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
                    <p className="text-xs text-muted-foreground">Replaced {formatDateTime(r.createdAt)}{r.changedBy ? ` by ${r.changedBy}` : ""}</p>
                    <p className="line-clamp-3 whitespace-pre-wrap">{String(r.snapshot.summary ?? "")}</p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </>
  );
}
