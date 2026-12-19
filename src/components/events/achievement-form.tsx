"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DateField, Field, TextField, toDateString, toLocalDate } from "@/components/mentoring/form-parts";
import { StudentPicker, type PickedStudent } from "@/components/mentoring/student-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_LEVELS,
  ACHIEVEMENT_LEVEL_LABELS,
  type AchievementCategory,
  type AchievementLevel,
  type AchievementView,
} from "@/modules/events/shared";
import { FileQueue, uploadFiles, type PendingFile } from "./document-manager";
import { errorMessage } from "./events-ui";
import { EventPicker, type PickedEvent } from "./pickers";

export type FormMode = "submit" | "create" | "edit";

const list = (v: string, sep: RegExp) => v.split(sep).map((s) => s.trim()).filter(Boolean);

interface Props {
  mode: FormMode;
  /** Present when editing. */
  achievement?: AchievementView;
  /** Fixes the student when staff record from a profile. */
  student?: PickedStudent;
  /** Staff can record award details; students cannot. */
  staff?: boolean;
  onDone: (id: string) => void;
  onCancel?: () => void;
}

/** One form for a student's own submission, staff-created records and edits (including resubmission after a correction request). */
export function AchievementForm({ mode, achievement, student, staff = false, onDone, onCancel }: Props) {
  const editing = mode === "edit";
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [form, setForm] = useState(() => ({
    student: student ?? (null as PickedStudent | null),
    title: achievement?.title ?? "",
    category: (achievement?.category ?? "HACKATHON") as AchievementCategory,
    level: (achievement?.level ?? "INSTITUTIONAL") as AchievementLevel,
    date: toLocalDate(achievement?.achievementDate) ?? (new Date() as Date | undefined),
    event: achievement?.eventId ? ({ id: achievement.eventId, name: achievement.eventName ?? "Linked event", startDate: achievement.achievementDate, category: "OTHER" } as PickedEvent) : (null as PickedEvent | null),
    eventName: achievement?.eventName ?? "",
    organizer: achievement?.organizer ?? "",
    position: achievement?.position ?? "",
    isTeam: achievement?.isTeam ?? false,
    teamMembers: achievement?.teamMembers.join(", ") ?? "",
    description: achievement?.description ?? "",
    awardDetails: achievement?.awardDetails ?? "",
    links: achievement?.links.join("\n") ?? "",
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    const clear = <T,>(v: string, map: (s: string) => T = (s) => s as T) => (v.trim() ? map(v.trim()) : editing ? null : undefined);
    const body = {
      title: form.title,
      category: form.category,
      level: form.level,
      achievementDate: toDateString(form.date),
      eventId: form.event?.id ?? (editing ? null : undefined),
      eventName: clear(form.eventName),
      organizer: clear(form.organizer),
      position: clear(form.position),
      description: clear(form.description),
      isTeam: form.isTeam,
      teamMembers: form.isTeam ? list(form.teamMembers, /[,\n]/) : [],
      links: list(form.links, /\n/),
      ...(staff ? { awardDetails: clear(form.awardDetails) } : {}),
      ...(mode === "create" ? { studentId: form.student?.id } : {}),
    };
    try {
      const saved = editing ? await apiRequest<AchievementView>(`/api/v1/achievements/${achievement!.id}`, "PATCH", body) : await apiRequest<AchievementView>("/api/v1/achievements", "POST", body);
      const failed = files.length ? await uploadFiles(`/api/v1/achievements/${saved.id}/documents`, files) : [];
      if (failed.length) toast.error(`Saved, but some files were not uploaded:\n${failed.join("\n")}`);
      else
        toast.success(
          editing
            ? saved.status === "PENDING_VERIFICATION" && achievement!.status !== "PENDING_VERIFICATION"
              ? "Saved and sent for verification."
              : "Changes saved."
            : mode === "submit"
              ? "Achievement submitted for verification."
              : saved.status === "APPROVED"
                ? "Achievement recorded and verified."
                : "Achievement recorded. It is waiting for another reviewer.",
        );
      onDone(saved.id);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The achievement could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  const valid = form.title.trim() && form.date && (mode !== "create" || form.student);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {mode === "create" && (
          <div className="sm:col-span-2">
            <Field id="ac-student" label="Student" error={errors.studentId}>
              {student ? <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p> : <StudentPicker id="ac-student" scope="students" value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />}
            </Field>
          </div>
        )}
        <div className="sm:col-span-2">
          <Field id="ac-title" label="Achievement title" error={errors.title}><Input id="ac-title" value={form.title} maxLength={200} onChange={(e) => set({ title: e.target.value })} aria-invalid={!!errors.title} /></Field>
        </div>
        <Field id="ac-cat" label="Category" error={errors.category}>
          <Select value={form.category} onValueChange={(v) => set({ category: v as AchievementCategory })}>
            <SelectTrigger id="ac-cat" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{ACHIEVEMENT_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{ACHIEVEMENT_CATEGORY_LABELS[c]}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field id="ac-level" label="Level" error={errors.level}>
          <Select value={form.level} onValueChange={(v) => set({ level: v as AchievementLevel })}>
            <SelectTrigger id="ac-level" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{ACHIEVEMENT_LEVELS.map((l) => <SelectItem key={l} value={l}>{ACHIEVEMENT_LEVEL_LABELS[l]}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <DateField id="ac-date" label="Achievement date" value={form.date} onChange={(d) => set({ date: d })} error={errors.achievementDate} />
        <Field id="ac-pos" label="Position or recognition received" error={errors.position}><Input id="ac-pos" value={form.position} maxLength={150} placeholder="e.g. First place, Best paper" onChange={(e) => set({ position: e.target.value })} /></Field>
        <div className="sm:col-span-2">
          <Field id="ac-event" label="Institutional event (optional)" hint="Link an event already recorded in Student 360, or enter the competition name below." error={errors.eventId}>
            <EventPicker id="ac-event" value={form.event} clearable onChange={(e) => set({ event: e, ...(e && !form.eventName ? { eventName: e.name } : {}) })} />
          </Field>
        </div>
        <Field id="ac-ename" label="Event or competition name (optional)" error={errors.eventName}><Input id="ac-ename" value={form.eventName} maxLength={200} onChange={(e) => set({ eventName: e.target.value })} /></Field>
        <Field id="ac-org" label="Organizer or issuing institution (optional)" error={errors.organizer}><Input id="ac-org" value={form.organizer} maxLength={200} onChange={(e) => set({ organizer: e.target.value })} /></Field>
        <div className="flex items-center gap-2 sm:col-span-2">
          <Switch id="ac-team" checked={form.isTeam} onCheckedChange={(v) => set({ isTeam: v })} />
          <label htmlFor="ac-team" className="text-sm">This was a team achievement</label>
        </div>
        {form.isTeam && (
          <div className="sm:col-span-2">
            <Field id="ac-members" label="Team members" hint="Separate names with commas." error={errors.teamMembers}><Input id="ac-members" value={form.teamMembers} onChange={(e) => set({ teamMembers: e.target.value })} /></Field>
          </div>
        )}
        <div className="sm:col-span-2"><TextField id="ac-desc" label="Description (optional)" value={form.description} onChange={(v) => set({ description: v })} error={errors.description} rows={4} /></div>
        {staff && <div className="sm:col-span-2"><TextField id="ac-award" label="Award or recognition details (optional)" value={form.awardDetails} onChange={(v) => set({ awardDetails: v })} error={errors.awardDetails} rows={2} maxLength={1000} /></div>}
        <div className="sm:col-span-2">
          <TextField id="ac-links" label="Supporting links (optional)" hint="One link per line, up to 5. Only http(s) links are accepted." value={form.links} onChange={(v) => set({ links: v })} error={errors.links} rows={2} maxLength={2600} />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <p className="text-sm font-medium">{editing ? "Add certificates or supporting documents" : "Certificates and supporting documents"}</p>
          <FileQueue files={files} onChange={setFiles} defaultKind={staff ? "AWARD_DOCUMENT" : "CERTIFICATE"} />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="button" onClick={save} disabled={busy || !valid}>
          {busy && <Loader2 className="animate-spin" />} {editing ? (achievement?.status === "CORRECTION_REQUESTED" ? "Save and resubmit" : "Save changes") : mode === "submit" ? "Submit for verification" : "Save record"}
        </Button>
      </div>
    </div>
  );
}

/** Dialog around the form for staff recording an achievement and for editing an existing record. */
export function AchievementDialog({ mode, achievement, student, staff, trigger }: { mode: "create" | "edit"; achievement?: AchievementView; student?: PickedStudent; staff?: boolean; trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const approved = achievement?.status === "APPROVED";
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger ?? (mode === "edit" ? <Button variant="outline"><Pencil /> Edit</Button> : <Button><Plus /> Add achievement</Button>)}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{mode === "edit" ? "Edit achievement" : "Record an achievement"}</DialogTitle>
          <DialogDescription>
            {mode === "edit"
              ? approved
                ? "This record is approved. Saving changes sends it back for verification; the approved version is kept in its history."
                : "Earlier versions stay available in the record's history."
              : "Records created here are marked as staff-created. They are verified on creation only when you hold verification rights for this student."}
          </DialogDescription>
        </DialogHeader>
        <AchievementForm mode={mode} achievement={achievement} student={student} staff={staff} onCancel={() => setOpen(false)} onDone={() => { setOpen(false); router.refresh(); }} />
      </DialogContent>
    </Dialog>
  );
}

/** Student submission page body: after saving, open the new record to track it. */
export function SubmitAchievementForm() {
  const router = useRouter();
  return <AchievementForm mode="submit" onDone={(id) => router.push(`/events/achievements/${id}`)} />;
}
