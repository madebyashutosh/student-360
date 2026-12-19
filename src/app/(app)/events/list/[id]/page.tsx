import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AddParticipantsDialog, EditParticipationDialog } from "@/components/events/participation-dialog";
import { CancelEventButton, EditEventButton } from "@/components/events/event-dialog";
import { DocumentManager } from "@/components/events/document-manager";
import { EventCategoryLabel, EventStatusBadge, Panel, StudentLink } from "@/components/events/events-ui";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { AppError } from "@/lib/errors/app-error";
import { formatDate } from "@/lib/utils";
import { PARTICIPATION_MODE_LABELS, PARTICIPATION_ROLE_LABELS, getEvent, listParticipation } from "@/modules/events";
import { requireEventsPage } from "../../guards";

export const metadata: Metadata = { title: "Event · Student 360" };

export default async function EventPage({ params }: { params: Promise<{ id: string }> }) {
  const { actor, caps } = await requireEventsPage();
  const { id } = await params;
  const event = await getEvent(actor, id).catch((err) => {
    if (err instanceof AppError && err.status === 404) return null;
    throw err;
  });
  if (!event) notFound();
  const participants = await listParticipation(actor, { page: 1, pageSize: 100, eventId: id });
  const cancelled = event.status === "CANCELLED";

  return (
    <>
      <PageHeader
        title={event.name}
        description={`${event.organizer}${event.venue ? ` · ${event.venue}` : ""}`}
        breadcrumbs={caps.student ? [{ label: "Events & Achievements", href: "/events/my-achievements" }, { label: "My Participation", href: "/events/my-participation" }, { label: event.name }] : [{ label: "Events & Achievements", href: "/events" }, { label: "Events", href: "/events/list" }, { label: event.name }]}
        actions={
          <div className="flex flex-wrap gap-2">
            {caps.record && !cancelled && <AddParticipantsDialog event={{ id: event.id, name: event.name, startDate: event.startDate, category: event.category }} />}
            {caps.manageEvents && !cancelled && <EditEventButton event={event} />}
            {caps.manageEvents && !cancelled && <CancelEventButton event={event} />}
          </div>
        }
      />
      {cancelled && (
        <Alert variant="warning">
          <AlertTitle>This event was cancelled</AlertTitle>
          <AlertDescription>{event.cancelReason}{event.cancelledAt ? ` (${formatDate(event.cancelledAt)})` : ""}. Existing participation records are kept.</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <Panel title={caps.student ? "My participation" : "Participation"}>
            {participants.total === 0 ? <p className="p-4 text-sm text-muted-foreground">No participation has been recorded for this event yet.</p> : (
              <Table>
                <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Role</TableHead><TableHead className="hidden sm:table-cell">Team</TableHead><TableHead className="hidden md:table-cell">Result</TableHead>{caps.record && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
                <TableBody>
                  {participants.items.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell className="max-w-52"><StudentLink student={p.student} /></TableCell>
                      <TableCell>{PARTICIPATION_ROLE_LABELS[p.role]}</TableCell>
                      <TableCell className="hidden max-w-40 truncate sm:table-cell">{p.teamName ?? "—"}</TableCell>
                      <TableCell className="hidden max-w-48 truncate md:table-cell">{[p.result, p.position].filter(Boolean).join(" · ") || "—"}</TableCell>
                      {caps.record && <TableCell><EditParticipationDialog participation={p} canDelete={caps.manageEvents} /></TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
            {participants.total > participants.items.length && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing {participants.items.length} of {participants.total}. Open Participation Records to see the rest.</p>}
          </Panel>
        </div>
        <div className="space-y-4">
          <Panel title="Details">
            <dl className="space-y-3 p-4 text-sm">
              <div><dt className="text-xs text-muted-foreground">Status</dt><dd><EventStatusBadge status={event.status} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Category</dt><dd><EventCategoryLabel category={event.category} /></dd></div>
              <div><dt className="text-xs text-muted-foreground">Dates</dt><dd>{formatDate(event.startDate)}{event.endDate.getTime() !== event.startDate.getTime() ? ` – ${formatDate(event.endDate)}` : ""}</dd></div>
              <div><dt className="text-xs text-muted-foreground">Participation type</dt><dd>{PARTICIPATION_MODE_LABELS[event.participationMode]}</dd></div>
              {event.description && <div><dt className="text-xs text-muted-foreground">Description</dt><dd className="whitespace-pre-wrap">{event.description}</dd></div>}
              <div><dt className="text-xs text-muted-foreground">Created</dt><dd>{formatDate(event.createdAt)}{event.createdBy ? ` by ${event.createdBy.name}` : ""}</dd></div>
            </dl>
          </Panel>
          <Panel title="Supporting documents">
            <div className="p-4">
              <DocumentManager uploadUrl={`/api/v1/events/${event.id}/documents`} documents={event.documents} canEdit={caps.manageEvents && !cancelled} defaultKind="OTHER" note="Brochures, schedules or event photographs. Visible to people who can open this module." />
            </div>
          </Panel>
        </div>
      </div>
    </>
  );
}
