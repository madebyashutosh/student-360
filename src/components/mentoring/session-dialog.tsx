"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { MEETING_TYPES, MEETING_TYPE_LABELS, type MeetingType, type SessionView } from "@/modules/mentoring/shared";
import { DateField, Field, TextField, toDateString, toLocalDate } from "./form-parts";
import { errorMessage } from "./mentoring-ui";
import { StudentPicker, type PickedStudent } from "./student-picker";

interface Props {
  /** Fixes the student (profile page). Without it the form shows a student search. */
  student?: PickedStudent;
  /** Present when editing an existing session. */
  session?: SessionView;
  canConfidential: boolean;
  trigger?: React.ReactNode;
}

export function SessionDialog({ student, session, canConfidential, trigger }: Props) {
  const router = useRouter();
  const editing = !!session;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const blank = () => ({
    student: student ?? null as PickedStudent | null,
    meetingDate: toLocalDate(session?.meetingDate) ?? new Date(),
    meetingType: (session?.meetingType ?? "IN_PERSON") as MeetingType,
    summary: session?.summary ?? "",
    academicObservations: session?.academicObservations ?? "",
    generalObservations: session?.generalObservations ?? "",
    supportNeeds: session?.supportNeeds ?? "",
    nextSteps: session?.nextSteps ?? "",
    confidentialNotes: session?.confidentialNotes ?? "",
    nextFollowUpDate: undefined as Date | undefined,
  });
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    const text = (v: string) => (editing ? v.trim() || null : v.trim() || undefined);
    const body = {
      meetingDate: toDateString(form.meetingDate),
      meetingType: form.meetingType,
      summary: form.summary,
      academicObservations: text(form.academicObservations),
      generalObservations: text(form.generalObservations),
      supportNeeds: text(form.supportNeeds),
      nextSteps: text(form.nextSteps),
      ...(canConfidential ? { confidentialNotes: text(form.confidentialNotes) } : {}),
    };
    try {
      if (editing) await apiRequest(`/api/v1/mentoring/sessions/${session.id}`, "PATCH", body);
      else await apiRequest("/api/v1/mentoring/sessions", "POST", { ...body, studentId: form.student?.id, nextFollowUpDate: toDateString(form.nextFollowUpDate) });
      toast.success(editing ? "Session updated. The previous version is kept in its history." : "Mentoring session recorded.");
      setOpen(false);
      if (!editing) setForm(blank());
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The session could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setForm(blank()); }}>
      <DialogTrigger asChild>{trigger ?? <Button><Plus /> Record session</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit mentoring session" : "Record mentoring session"}</DialogTitle>
          <DialogDescription>{editing ? "Earlier versions stay available in the session history." : "Observations are visible to staff responsible for this student. Use the confidential field for sensitive matters."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {!editing && (
            <div className="sm:col-span-2">
              <Field id="ms-student" label="Student" error={errors.studentId}>
                {student ? <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p> : <StudentPicker id="ms-student" value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />}
              </Field>
            </div>
          )}
          <DateField id="ms-date" label="Meeting date" value={form.meetingDate} onChange={(d) => set({ meetingDate: d })} error={errors.meetingDate} />
          <Field id="ms-type" label="Meeting type" error={errors.meetingType}>
            <Select value={form.meetingType} onValueChange={(v) => set({ meetingType: v as MeetingType })}>
              <SelectTrigger id="ms-type" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{MEETING_TYPES.map((t) => <SelectItem key={t} value={t}>{MEETING_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2"><TextField id="ms-summary" label="Discussion summary" value={form.summary} onChange={(v) => set({ summary: v })} error={errors.summary} /></div>
          <TextField id="ms-acad" label="Academic observations" value={form.academicObservations} onChange={(v) => set({ academicObservations: v })} error={errors.academicObservations} />
          <TextField id="ms-gen" label="General observations" value={form.generalObservations} onChange={(v) => set({ generalObservations: v })} error={errors.generalObservations} />
          <TextField id="ms-support" label="Areas needing support" value={form.supportNeeds} onChange={(v) => set({ supportNeeds: v })} error={errors.supportNeeds} />
          <TextField id="ms-next" label="Suggested next steps" value={form.nextSteps} onChange={(v) => set({ nextSteps: v })} error={errors.nextSteps} />
          {!editing && <DateField id="ms-follow" label="Next follow-up date (optional)" value={form.nextFollowUpDate} onChange={(d) => set({ nextFollowUpDate: d })} error={errors.nextFollowUpDate} hint="Creates a tracked follow-up linked to this session." />}
          {canConfidential && (
            <div className="sm:col-span-2">
              <TextField id="ms-conf" label="Confidential notes" value={form.confidentialNotes} onChange={(v) => set({ confidentialNotes: v })} error={errors.confidentialNotes} hint="Visible only to the assigned mentor and staff explicitly cleared for confidential notes. Never shown on the general profile or in exports." />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || (!editing && !form.student) || !form.summary.trim()}>
            {busy && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Save session"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
