import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRightLeft, Lock, Pencil } from "lucide-react";
import { AddFollowUpDialog, FollowUpActions } from "@/components/mentoring/follow-up-dialogs";
import { InterventionDialog, InterventionStatusDialog } from "@/components/mentoring/intervention-dialogs";
import { FollowUpBadge, InterventionStatusBadge, Panel, PriorityBadge, StudentCell, TextBlock, studentContext } from "@/components/mentoring/mentoring-ui";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AppError } from "@/lib/errors/app-error";
import { formatDate, formatDateTime } from "@/lib/utils";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { CATEGORY_LABELS, STATUS_LABELS, getIntervention, getMentoringOptions, holdsPermission, listRevisions } from "@/modules/mentoring";

export const metadata: Metadata = { title: "Intervention · Student 360" };

export default async function InterventionPage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  const { id } = await params;
  const detail = await getIntervention(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    if (err instanceof AppError && err.status === 403) return denyAccess();
    throw err;
  });
  if (!detail) notFound();
  const { intervention: iv, events, followUps } = detail;
  const reads = holdsPermission(actor, "mentoring:read");
  const [canEdit, revisions, options] = await Promise.all([
    canAccessModule(actor, "mentoring", "EDIT"),
    reads ? listRevisions(actor, "INTERVENTION", id) : Promise.resolve([]),
    reads ? getMentoringOptions(actor) : Promise.resolve(null),
  ]);
  const writable = canEdit && holdsPermission(actor, "mentoring:write");
  const open = iv.status !== "CLOSED";
  const student = { id: iv.student.id, name: iv.student.name, institutionalId: iv.student.institutionalId };

  return (
    <>
      <PageHeader
        title={iv.reason}
        description={`${CATEGORY_LABELS[iv.category]} · opened ${formatDate(iv.createdAt)}`}
        breadcrumbs={[{ label: "Mentoring & Support", href: reads ? "/mentoring" : undefined }, { label: "Interventions", href: "/mentoring/interventions" }, { label: iv.student.name }]}
        actions={writable && open ? (
          <div className="flex gap-2">
            <InterventionDialog intervention={iv} responsible={options?.responsible} canConfidential={holdsPermission(actor, "mentoring:confidential")} trigger={<Button variant="outline"><Pencil /> Edit</Button>} />
            <InterventionStatusDialog intervention={iv} trigger={<Button><ArrowRightLeft /> Change status</Button>} />
          </div>
        ) : undefined}
      />
      <div className="flex flex-wrap items-center gap-2"><InterventionStatusBadge status={iv.status} /><PriorityBadge priority={iv.priority} /></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title="Concern and plan">
            <dl className="space-y-3 p-4">
              <TextBlock label="Description of the concern">{iv.description}</TextBlock>
              <TextBlock label="Action taken or planned">{iv.actionPlan}</TextBlock>
              <TextBlock label="Resolution notes">{iv.resolutionNotes}</TextBlock>
            </dl>
          </Panel>
          {iv.confidentialNotes && (
            <Alert variant="warning">
              <Lock />
              <AlertTitle>Confidential notes</AlertTitle>
              <AlertDescription><p className="whitespace-pre-wrap text-foreground">{iv.confidentialNotes}</p><p className="mt-1 text-xs">Access to these notes is audit-logged.</p></AlertDescription>
            </Alert>
          )}
          <Panel title="Follow-ups" actions={writable && open ? <AddFollowUpDialog student={student} interventionId={id} /> : undefined}>
            {followUps.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No follow-ups are linked to this intervention.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Due</TableHead><TableHead>Status</TableHead><TableHead>Note</TableHead><TableHead className="w-40" /></TableRow></TableHeader>
                <TableBody>
                  {followUps.map((f) => (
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
          <Panel title="History">
            <ol className="divide-y">
              {events.map((e) => (
                <li key={e.id} className="px-4 py-3 text-sm">
                  <p className="font-medium">
                    {e.type === "CREATED" ? "Intervention opened" : e.type === "UPDATED" ? "Details updated" : `Status: ${e.fromStatus ? STATUS_LABELS[e.fromStatus] : "—"} → ${e.toStatus ? STATUS_LABELS[e.toStatus] : "—"}`}
                  </p>
                  {e.note && <p className="whitespace-pre-wrap text-muted-foreground">{e.note}</p>}
                  <p className="text-xs text-muted-foreground">{formatDateTime(e.createdAt)}{e.actor ? ` · ${e.actor.name}` : ""}</p>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Student"><div className="space-y-1 p-4"><StudentCell student={iv.student} /><p className="text-xs text-muted-foreground">{studentContext(iv.student)}</p></div></Panel>
          <Panel title="Details">
            <dl className="space-y-2 p-4 text-sm">
              <div><dt className="text-xs text-muted-foreground">Responsible</dt><dd>{iv.responsible.name}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Created by</dt><dd>{iv.createdBy?.name ?? "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Expected follow-up</dt><dd>{iv.expectedFollowUpOn ? formatDate(iv.expectedFollowUpOn) : "—"}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Resolved</dt><dd>{iv.resolvedAt ? formatDateTime(iv.resolvedAt) : "—"}</dd></div>
            </dl>
          </Panel>
          {reads && (
            <Panel title={`Earlier versions (${revisions.length})`}>
              {revisions.length === 0 ? <p className="p-4 text-sm text-muted-foreground">The details have not been edited.</p> : (
                <ul className="divide-y">
                  {revisions.map((r) => (
                    <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
                      <p className="text-xs text-muted-foreground">Replaced {formatDateTime(r.createdAt)}{r.changedBy ? ` by ${r.changedBy}` : ""}</p>
                      <p className="line-clamp-3 whitespace-pre-wrap">{String(r.snapshot.reason ?? "")}</p>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}
