"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DateField, Field, TextField, toDateString, toLocalDate } from "@/components/mentoring/form-parts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, PARTICIPATION_MODES, PARTICIPATION_MODE_LABELS, type EventCategory, type EventParticipationMode, type EventView } from "@/modules/events/shared";
import { errorMessage } from "./events-ui";

export function EventDialog({ event, trigger }: { event?: EventView; trigger?: React.ReactNode }) {
  const router = useRouter();
  const editing = !!event;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const blank = () => ({
    name: event?.name ?? "",
    category: (event?.category ?? "HACKATHON") as EventCategory,
    description: event?.description ?? "",
    organizer: event?.organizer ?? "",
    startDate: toLocalDate(event?.startDate) ?? (new Date() as Date | undefined),
    endDate: toLocalDate(event?.endDate) ?? (new Date() as Date | undefined),
    venue: event?.venue ?? "",
    participationMode: (event?.participationMode ?? "INDIVIDUAL_OR_TEAM") as EventParticipationMode,
  });
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    const body = {
      name: form.name,
      category: form.category,
      organizer: form.organizer,
      startDate: toDateString(form.startDate),
      endDate: toDateString(form.endDate),
      participationMode: form.participationMode,
      description: editing ? form.description.trim() || null : form.description.trim() || undefined,
      venue: editing ? form.venue.trim() || null : form.venue.trim() || undefined,
    };
    try {
      if (editing) await apiRequest(`/api/v1/events/${event.id}`, "PATCH", body);
      else await apiRequest("/api/v1/events", "POST", body);
      toast.success(editing ? "Event updated." : "Event created.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The event could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setForm(blank()); }}>
      <DialogTrigger asChild>{trigger ?? <Button><Plus /> Create event</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit event" : "Create event"}</DialogTitle>
          <DialogDescription>{editing ? "Participation records keep pointing at this event." : "Create the event once, then add any number of students to it from Participation Records."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="ev-name" label="Event name" error={errors.name}><Input id="ev-name" value={form.name} maxLength={200} onChange={(e) => set({ name: e.target.value })} aria-invalid={!!errors.name} /></Field>
          </div>
          <Field id="ev-cat" label="Category" error={errors.category}>
            <Select value={form.category} onValueChange={(v) => set({ category: v as EventCategory })}>
              <SelectTrigger id="ev-cat" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{EVENT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{EVENT_CATEGORY_LABELS[c]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id="ev-mode" label="Participation type" error={errors.participationMode}>
            <Select value={form.participationMode} onValueChange={(v) => set({ participationMode: v as EventParticipationMode })}>
              <SelectTrigger id="ev-mode" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{PARTICIPATION_MODES.map((m) => <SelectItem key={m} value={m}>{PARTICIPATION_MODE_LABELS[m]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id="ev-org" label="Organizer" error={errors.organizer}><Input id="ev-org" value={form.organizer} maxLength={200} onChange={(e) => set({ organizer: e.target.value })} aria-invalid={!!errors.organizer} /></Field>
          <Field id="ev-venue" label="Venue or location (optional)" error={errors.venue}><Input id="ev-venue" value={form.venue} maxLength={200} onChange={(e) => set({ venue: e.target.value })} /></Field>
          <DateField id="ev-start" label="Start date" value={form.startDate} onChange={(d) => set({ startDate: d })} error={errors.startDate} />
          <DateField id="ev-end" label="End date" value={form.endDate} onChange={(d) => set({ endDate: d })} error={errors.endDate} hint="Use the same date for a one-day event." />
          <div className="sm:col-span-2"><TextField id="ev-desc" label="Description (optional)" value={form.description} onChange={(v) => set({ description: v })} error={errors.description} rows={4} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || !form.name.trim() || !form.organizer.trim() || !form.startDate || !form.endDate}>
            {busy && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Create event"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const EditEventButton = ({ event }: { event: EventView }) => <EventDialog event={event} trigger={<Button variant="outline"><Pencil /> Edit</Button>} />;

export function CancelEventButton({ event }: { event: EventView }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");

  async function cancel() {
    if (!reason.trim()) return void toast.error("Give a reason for cancelling");
    setBusy(true);
    try {
      await apiRequest(`/api/v1/events/${event.id}/cancel`, "POST", { reason });
      toast.success("Event cancelled. Existing participation records are kept.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The event could not be cancelled"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>Cancel event</Button>
      <ConfirmDialog open={open} onOpenChange={setOpen} title="Cancel this event?" description="A cancelled event no longer accepts participation. Existing records are kept for the history." confirmLabel="Cancel event" destructive pending={busy} onConfirm={cancel}>
        <TextField id="ev-cancel" label="Reason" value={reason} onChange={setReason} rows={2} maxLength={500} />
      </ConfirmDialog>
    </>
  );
}
