"use client";

import { Check, Loader2, Plus, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { FollowUpView } from "@/modules/mentoring/shared";
import { DateField, Field, TextField, toDateString } from "./form-parts";
import { errorMessage } from "./mentoring-ui";
import { StudentPicker, type PickedStudent } from "./student-picker";
import { Input } from "@/components/ui/input";

export function AddFollowUpDialog({ student, sessionId, interventionId, trigger }: { student?: PickedStudent; sessionId?: string; interventionId?: string; trigger?: React.ReactNode }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<PickedStudent | null>(student ?? null);
  const [due, setDue] = useState<Date | undefined>();
  const [note, setNote] = useState("");

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      await apiRequest("/api/v1/mentoring/follow-ups", "POST", { studentId: picked?.id, dueDate: toDateString(due), note, sessionId, interventionId });
      toast.success("Follow-up scheduled.");
      setOpen(false);
      setDue(undefined);
      setNote("");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The follow-up could not be scheduled"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger ?? <Button variant="outline"><Plus /> Add follow-up</Button>}</DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Schedule a follow-up</DialogTitle>
          <DialogDescription>Describe what to follow up on. Do not put confidential details here; this text is visible wherever follow-ups are listed.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field id="fu-student" label="Student" error={errors.studentId}>
            {student ? <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p> : <StudentPicker id="fu-student" value={picked} onChange={setPicked} invalid={!!errors.studentId} />}
          </Field>
          <DateField id="fu-due" label="Due date" value={due} onChange={setDue} error={errors.dueDate} />
          <TextField id="fu-note" label="What to follow up" value={note} onChange={setNote} error={errors.note} rows={3} maxLength={1000} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={save} disabled={busy || !picked || !due || !note.trim()}>{busy && <Loader2 className="animate-spin" />} Schedule</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function FollowUpActions({ followUp }: { followUp: Pick<FollowUpView, "id" | "note" | "status"> }) {
  const router = useRouter();
  const [completing, setCompleting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState("");
  const [next, setNext] = useState<Date | undefined>();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();
  if (followUp.status !== "PENDING") return null;

  async function run(path: string, body: unknown, done: string, close: () => void) {
    setBusy(true);
    setError(undefined);
    try {
      await apiRequest(`/api/v1/mentoring/follow-ups/${followUp.id}/${path}`, "POST", body);
      toast.success(done);
      close();
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "The follow-up could not be updated"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => setCompleting(true)}><Check /> Complete</Button>
      <Button size="icon-sm" variant="ghost" aria-label="Cancel follow-up" onClick={() => setCancelling(true)}><X /></Button>

      <Dialog open={completing} onOpenChange={(v) => !busy && setCompleting(v)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Complete follow-up</DialogTitle>
            <DialogDescription>{followUp.note}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <TextField id="fc-notes" label="Follow-up notes" value={notes} onChange={setNotes} error={error} rows={3} />
            <DateField id="fc-next" label="Next follow-up date (optional)" value={next} onChange={setNext} />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCompleting(false)} disabled={busy}>Cancel</Button>
            <Button disabled={busy || !notes.trim()} onClick={() => run("complete", { completionNotes: notes, nextDueDate: toDateString(next) }, "Follow-up completed.", () => { setCompleting(false); setNotes(""); setNext(undefined); })}>
              {busy && <Loader2 className="animate-spin" />} Mark complete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={cancelling}
        onOpenChange={setCancelling}
        title="Cancel this follow-up?"
        description="It stays in the history as cancelled with your reason."
        confirmLabel="Cancel follow-up"
        destructive
        pending={busy}
        onConfirm={() => reason.trim() && run("cancel", { reason }, "Follow-up cancelled.", () => { setCancelling(false); setReason(""); })}
      >
        <div className="space-y-1.5">
          <Input aria-label="Reason" placeholder="Reason for cancelling" value={reason} onChange={(e) => setReason(e.target.value)} />
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      </ConfirmDialog>
    </div>
  );
}
