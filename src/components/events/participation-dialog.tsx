"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { PickedStudent } from "@/components/mentoring/student-picker";
import { DateField, Field, toDateString, toLocalDate } from "@/components/mentoring/form-parts";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { PARTICIPATION_ROLES, PARTICIPATION_ROLE_LABELS, type ParticipationRole, type ParticipationView } from "@/modules/events/shared";
import { errorMessage } from "./events-ui";
import { EventPicker, MultiStudentPicker, type PickedEvent } from "./pickers";

const isTeamRole = (r: ParticipationRole) => r === "TEAM_MEMBER" || r === "REPRESENTATIVE";
const splitList = (v: string) => v.split(/[,\n]/).map((s) => s.trim()).filter(Boolean);

interface AddProps {
  /** Fixes the event (event page). Without it the form shows an event search. */
  event?: PickedEvent;
  /** Fixes the student (profile page). */
  student?: PickedStudent;
  trigger?: React.ReactNode;
}

/** Records one or many students against an event, so the event is never recreated per student. */
export function AddParticipantsDialog({ event, student, trigger }: AddProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const blank = () => ({
    event: event ?? (null as PickedEvent | null),
    students: student ? [student] : ([] as PickedStudent[]),
    role: "INDIVIDUAL" as ParticipationRole,
    date: undefined as Date | undefined,
    teamName: "",
    teamMembers: "",
    result: "",
    position: "",
  });
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const res = await apiRequest<{ added: number; alreadyRecorded: { name: string }[] }>("/api/v1/participation", "POST", {
        eventId: form.event?.id,
        studentIds: form.students.map((s) => s.id),
        role: form.role,
        participationDate: toDateString(form.date),
        teamName: form.teamName.trim() || undefined,
        teamMembers: splitList(form.teamMembers),
        result: form.result.trim() || undefined,
        position: form.position.trim() || undefined,
      });
      const repeats = res.alreadyRecorded.length;
      toast.success(`${res.added} participation record${res.added === 1 ? "" : "s"} added.${repeats ? ` ${repeats} already recorded for this event.` : ""}`);
      setOpen(false);
      setForm(blank());
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "Participation could not be recorded"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setForm(blank()); }}>
      <DialogTrigger asChild>{trigger ?? <Button><Plus /> Add participants</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Record participation</DialogTitle>
          <DialogDescription>Add one or more students to the same event. The role and result entered here apply to everyone selected; edit individual records afterwards if they differ.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field id="pt-event" label="Event" error={errors.eventId}>
              {event ? <p className="text-sm">{event.name}</p> : <EventPicker id="pt-event" value={form.event} onChange={(e) => set({ event: e })} invalid={!!errors.eventId} />}
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field id="pt-students" label="Students" error={errors.studentIds} hint="Search and add as many students as needed.">
              {student ? <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p> : <MultiStudentPicker id="pt-students" value={form.students} onChange={(s) => set({ students: s })} invalid={!!errors.studentIds} />}
            </Field>
          </div>
          <Field id="pt-role" label="Participation role" error={errors.role}>
            <Select value={form.role} onValueChange={(v) => set({ role: v as ParticipationRole })}>
              <SelectTrigger id="pt-role" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{PARTICIPATION_ROLES.map((r) => <SelectItem key={r} value={r}>{PARTICIPATION_ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <DateField id="pt-date" label="Participation date (optional)" value={form.date} onChange={(d) => set({ date: d })} error={errors.participationDate} hint="Defaults to the event's start date." />
          {isTeamRole(form.role) && (
            <>
              <Field id="pt-team" label="Team name" error={errors.teamName}><Input id="pt-team" value={form.teamName} maxLength={150} onChange={(e) => set({ teamName: e.target.value })} /></Field>
              <Field id="pt-members" label="Team members" error={errors.teamMembers} hint="Separate names with commas."><Input id="pt-members" value={form.teamMembers} onChange={(e) => set({ teamMembers: e.target.value })} /></Field>
            </>
          )}
          <Field id="pt-result" label="Result or outcome (optional)" error={errors.result}><Input id="pt-result" value={form.result} maxLength={300} onChange={(e) => set({ result: e.target.value })} /></Field>
          <Field id="pt-pos" label="Position or rank (optional)" error={errors.position}><Input id="pt-pos" value={form.position} maxLength={100} onChange={(e) => set({ position: e.target.value })} /></Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || !form.event || form.students.length === 0}>
            {busy && <Loader2 className="animate-spin" />} Add {form.students.length > 1 ? `${form.students.length} students` : "participant"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Edit or remove one participation record. */
export function EditParticipationDialog({ participation, canDelete, trigger }: { participation: ParticipationView; canDelete: boolean; trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const blank = () => ({
    role: participation.role,
    date: toLocalDate(participation.participationDate),
    teamName: participation.teamName ?? "",
    teamMembers: participation.teamMembers.join(", "),
    result: participation.result ?? "",
    position: participation.position ?? "",
  });
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await apiRequest(`/api/v1/participation/${participation.id}`, "PATCH", {
        role: form.role,
        participationDate: toDateString(form.date),
        teamName: isTeamRole(form.role) ? form.teamName.trim() || null : null,
        teamMembers: isTeamRole(form.role) ? splitList(form.teamMembers) : [],
        result: form.result.trim() || null,
        position: form.position.trim() || null,
      });
      toast.success("Participation updated.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The record could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await apiRequest(`/api/v1/participation/${participation.id}`, "DELETE");
      toast.success("Participation removed.");
      setConfirm(false);
      setOpen(false);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The record could not be removed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setForm(blank()); }}>
        <DialogTrigger asChild>{trigger ?? <Button variant="ghost" size="icon" aria-label={`Edit participation of ${participation.student.name}`}><Pencil /></Button>}</DialogTrigger>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Edit participation</DialogTitle>
            <DialogDescription>{participation.student.name} · {participation.event.name}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="ep-role" label="Participation role" error={errors.role}>
              <Select value={form.role} onValueChange={(v) => set({ role: v as ParticipationRole })}>
                <SelectTrigger id="ep-role" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{PARTICIPATION_ROLES.map((r) => <SelectItem key={r} value={r}>{PARTICIPATION_ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
            <DateField id="ep-date" label="Participation date" value={form.date} onChange={(d) => set({ date: d })} error={errors.participationDate} />
            {isTeamRole(form.role) && (
              <>
                <Field id="ep-team" label="Team name" error={errors.teamName}><Input id="ep-team" value={form.teamName} maxLength={150} onChange={(e) => set({ teamName: e.target.value })} /></Field>
                <Field id="ep-members" label="Team members" error={errors.teamMembers} hint="Separate names with commas."><Input id="ep-members" value={form.teamMembers} onChange={(e) => set({ teamMembers: e.target.value })} /></Field>
              </>
            )}
            <Field id="ep-result" label="Result or outcome" error={errors.result}><Input id="ep-result" value={form.result} maxLength={300} onChange={(e) => set({ result: e.target.value })} /></Field>
            <Field id="ep-pos" label="Position or rank" error={errors.position}><Input id="ep-pos" value={form.position} maxLength={100} onChange={(e) => set({ position: e.target.value })} /></Field>
          </div>
          <DialogFooter className="sm:justify-between">
            {canDelete ? <Button variant="outline" onClick={() => setConfirm(true)} disabled={busy}><Trash2 /> Remove</Button> : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
              <Button onClick={save} disabled={busy || !form.date}>{busy && <Loader2 className="animate-spin" />} Save changes</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Remove this participation record?" description={`${participation.student.name}'s participation in ${participation.event.name} will be removed. The removal is recorded in the audit log.`} confirmLabel="Remove" destructive pending={busy} onConfirm={remove} />
    </>
  );
}
