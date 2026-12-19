"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import {
  CATEGORY_LABELS,
  INTERVENTION_CATEGORIES,
  INTERVENTION_PRIORITIES,
  INTERVENTION_STATUSES,
  PRIORITY_LABELS,
  STATUS_LABELS,
  type InterventionCategory,
  type InterventionPriority,
  type InterventionStatus,
  type InterventionView,
  type PersonRef,
} from "@/modules/mentoring/shared";
import { DateField, Field, TextField, toDateString } from "./form-parts";
import { errorMessage } from "./mentoring-ui";
import { StudentPicker, type PickedStudent } from "./student-picker";

const DEFAULT = "__default__";

interface FormProps {
  student?: PickedStudent;
  intervention?: InterventionView;
  /** Staff who can be made responsible. Omitted for referrals, where the server picks the student's mentor. */
  responsible?: PersonRef[];
  canConfidential: boolean;
  /** Faculty referrals search the general student scope. */
  studentScope?: "mentoring" | "students";
  trigger?: React.ReactNode;
}

export function InterventionDialog({ student, intervention, responsible, canConfidential, studentScope = "mentoring", trigger }: FormProps) {
  const router = useRouter();
  const editing = !!intervention;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const blank = () => ({
    student: student ?? (null as PickedStudent | null),
    category: (intervention?.category ?? "ACADEMIC") as InterventionCategory,
    priority: (intervention?.priority ?? "MEDIUM") as InterventionPriority,
    reason: intervention?.reason ?? "",
    description: intervention?.description ?? "",
    actionPlan: intervention?.actionPlan ?? "",
    responsibleId: intervention?.responsible.id ?? DEFAULT,
    expectedFollowUpOn: undefined as Date | undefined,
    confidentialNotes: intervention?.confidentialNotes ?? "",
  });
  const [form, setForm] = useState(blank);
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      const common = { category: form.category, priority: form.priority, reason: form.reason, description: form.description };
      if (editing) {
        await apiRequest(`/api/v1/mentoring/interventions/${intervention.id}`, "PATCH", {
          ...common,
          actionPlan: form.actionPlan.trim() || null,
          ...(form.responsibleId !== DEFAULT ? { responsibleId: form.responsibleId } : {}),
          ...(canConfidential ? { confidentialNotes: form.confidentialNotes.trim() || null } : {}),
        });
      } else {
        await apiRequest("/api/v1/mentoring/interventions", "POST", {
          ...common,
          studentId: form.student?.id,
          actionPlan: form.actionPlan.trim() || undefined,
          responsibleId: form.responsibleId === DEFAULT ? undefined : form.responsibleId,
          expectedFollowUpOn: toDateString(form.expectedFollowUpOn),
          ...(canConfidential && form.confidentialNotes.trim() ? { confidentialNotes: form.confidentialNotes.trim() } : {}),
        });
      }
      toast.success(editing ? "Intervention updated. The previous version is kept." : "Intervention created.");
      setOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The intervention could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (v) setForm(blank()); }}>
      <DialogTrigger asChild>{trigger ?? <Button><Plus /> New intervention</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit intervention" : "New support intervention"}</DialogTitle>
          <DialogDescription>{editing ? "Status changes are made separately so they stay in the history." : "Describe the concern and the support planned. The intervention starts as Open."}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {!editing && (
            <div className="sm:col-span-2">
              <Field id="iv-student" label="Student" error={errors.studentId}>
                {student ? <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p> : <StudentPicker id="iv-student" scope={studentScope} value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />}
              </Field>
            </div>
          )}
          <Field id="iv-category" label="Category" error={errors.category}>
            <Select value={form.category} onValueChange={(v) => set({ category: v as InterventionCategory })}>
              <SelectTrigger id="iv-category" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{INTERVENTION_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{CATEGORY_LABELS[c]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field id="iv-priority" label="Priority" error={errors.priority}>
            <Select value={form.priority} onValueChange={(v) => set({ priority: v as InterventionPriority })}>
              <SelectTrigger id="iv-priority" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{INTERVENTION_PRIORITIES.map((p) => <SelectItem key={p} value={p}>{PRIORITY_LABELS[p]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <div className="sm:col-span-2">
            <Field id="iv-reason" label="Reason for intervention" error={errors.reason}>
              <Input id="iv-reason" maxLength={300} value={form.reason} onChange={(e) => set({ reason: e.target.value })} aria-invalid={!!errors.reason} />
            </Field>
          </div>
          <div className="sm:col-span-2"><TextField id="iv-desc" label="Description of the concern" value={form.description} onChange={(v) => set({ description: v })} error={errors.description} /></div>
          <div className="sm:col-span-2"><TextField id="iv-plan" label="Action taken or planned" value={form.actionPlan} onChange={(v) => set({ actionPlan: v })} error={errors.actionPlan} /></div>
          {responsible && (
            <Field id="iv-resp" label="Responsible person" error={errors.responsibleId} hint={editing ? undefined : "Defaults to you."}>
              <Select value={form.responsibleId} onValueChange={(v) => set({ responsibleId: v })}>
                <SelectTrigger id="iv-resp" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {!editing && <SelectItem value={DEFAULT}>Me</SelectItem>}
                  {responsible.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </Field>
          )}
          {!editing && <DateField id="iv-follow" label="Expected follow-up date (optional)" value={form.expectedFollowUpOn} onChange={(d) => set({ expectedFollowUpOn: d })} error={errors.expectedFollowUpOn} hint="Creates a tracked follow-up." />}
          {canConfidential && (
            <div className="sm:col-span-2"><TextField id="iv-conf" label="Confidential notes" value={form.confidentialNotes} onChange={(v) => set({ confidentialNotes: v })} error={errors.confidentialNotes} hint="Visible only to staff cleared for confidential notes." /></div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || (!editing && !form.student) || !form.reason.trim() || !form.description.trim()}>
            {busy && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Create intervention"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function InterventionStatusDialog({ intervention, trigger }: { intervention: InterventionView; trigger: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const next = INTERVENTION_STATUSES.filter((s) => s !== intervention.status);
  const [status, setStatus] = useState<InterventionStatus>(next[0]);
  const [note, setNote] = useState("");
  const [resolution, setResolution] = useState(intervention.resolutionNotes ?? "");
  const [followUp, setFollowUp] = useState<Date | undefined>();
  const finishing = status === "RESOLVED" || status === "CLOSED";

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await apiRequest(`/api/v1/mentoring/interventions/${intervention.id}/status`, "POST", {
        status,
        note: note.trim() || undefined,
        resolutionNotes: finishing ? resolution.trim() || undefined : undefined,
        nextFollowUpDate: !finishing ? toDateString(followUp) : undefined,
      });
      toast.success(`Status changed to ${STATUS_LABELS[status].toLowerCase()}.`);
      setOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The status could not be changed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Change status</DialogTitle>
          <DialogDescription>{intervention.reason}. Every change is recorded in the intervention history. A closed intervention cannot be reopened.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field id="st-status" label="New status" error={errors.status}>
            <Select value={status} onValueChange={(v) => setStatus(v as InterventionStatus)}>
              <SelectTrigger id="st-status" className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>{next.map((s) => <SelectItem key={s} value={s}>{STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <TextField id="st-note" label="Note (optional)" value={note} onChange={setNote} error={errors.note} rows={2} />
          {finishing ? (
            <TextField id="st-res" label="Resolution notes" value={resolution} onChange={setResolution} error={errors.resolutionNotes} hint="Required to resolve or close." />
          ) : (
            <DateField id="st-follow" label={status === "FOLLOW_UP_REQUIRED" ? "Follow-up date" : "Follow-up date (optional)"} value={followUp} onChange={setFollowUp} error={errors.nextFollowUpDate} />
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || (finishing && !resolution.trim())}>
            {busy && <Loader2 className="animate-spin" />} Change status
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
