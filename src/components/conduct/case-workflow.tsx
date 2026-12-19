"use client";

import { Check, ClipboardCheck, FileWarning, Gavel, Loader2, Lock, Mail, MessageSquarePlus, StickyNote, UserCheck, type LucideIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DateField, Field, TextField, toDateString } from "@/components/mentoring/form-parts";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { apiRequest } from "@/lib/api/client";
import { ACTION_KINDS, ACTION_LABELS, FINDINGS, FINDING_LABELS, NOTE_KINDS, NOTE_LABELS, type CasePermissions, type ConductCaseStatus, type ConductFinding, type ReviewerOption } from "@/modules/conduct/shared";
import { errorMessage } from "./conduct-ui";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  submitLabel: string;
  /** Returns the success message; throws to keep the dialog open. */
  onSubmit: () => Promise<string>;
  destructive?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}

function ActionDialog({ open, onOpenChange, title, description, submitLabel, onSubmit, destructive, disabled, children }: DialogProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      toast.success(await onSubmit());
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err, "The action could not be completed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">{children}</div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button type="button" variant={destructive ? "destructive" : "default"} onClick={submit} disabled={busy || disabled}>{busy && <Loader2 className="animate-spin" />} {submitLabel}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const post = (caseId: string, path: string, body?: unknown) => apiRequest(`/api/v1/conduct/cases/${caseId}/${path}`, "POST", body);

function NoteDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [kind, setKind] = useState<(typeof NOTE_KINDS)[number]>("REVIEW");
  const [body, setBody] = useState("");
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Add an internal note" description="Notes are internal. They are never shown to the student." submitLabel="Add note" disabled={!body.trim()} onSubmit={async () => { await post(p.caseId, "notes", { kind, body }); setBody(""); return "Note added."; }}>
      <Field id="cd-note-kind" label="Note type">
        <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
          <SelectTrigger id="cd-note-kind" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{NOTE_KINDS.map((k) => <SelectItem key={k} value={k}>{NOTE_LABELS[k]}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <TextField id="cd-note" label="Note" value={body} onChange={setBody} rows={5} maxLength={4000} />
    </ActionDialog>
  );
}

function AssignDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void; current: string | null }) {
  const [options, setOptions] = useState<ReviewerOption[] | null>(null);
  const [value, setValue] = useState(p.current ?? "");
  useEffect(() => {
    if (!p.open || options) return;
    apiRequest<ReviewerOption[]>(`/api/v1/conduct/cases/${p.caseId}/reviewers`, "GET").then(setOptions).catch(() => setOptions([]));
  }, [p.open, p.caseId, options]);
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Assign reviewing authority" description="The person assigned gains access to this one case, within their module permissions. Only staff with access to Conduct Records are listed." submitLabel="Assign" disabled={!value} onSubmit={async () => { await post(p.caseId, "assign", { reviewerId: value }); return "Reviewer assigned."; }}>
      <Field id="cd-reviewer" label="Reviewing authority">
        <Select value={value} onValueChange={setValue} disabled={!options}>
          <SelectTrigger id="cd-reviewer" className="w-full"><SelectValue placeholder={options ? "Select a staff member" : "Loading…"} /></SelectTrigger>
          <SelectContent>{(options ?? []).map((o) => <SelectItem key={o.id} value={o.id}>{o.name}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
    </ActionDialog>
  );
}

function RequestDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void; evidence: { id: string; fileName: string }[] }) {
  const [summary, setSummary] = useState("");
  const [deadline, setDeadline] = useState<Date | undefined>();
  const [shared, setShared] = useState<string[]>([]);
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Request the student's response" description="The student is formally invited to respond. They see only the summary below and the evidence you choose to share; nothing else about the case." submitLabel="Send request" disabled={summary.trim().length < 10} onSubmit={async () => { await post(p.caseId, "response-request", { sharedSummary: summary, deadline: deadline ? toDateString(deadline) : null, documentIds: shared }); setSummary(""); return "Response requested. The student can now respond."; }}>
      <TextField id="cd-summary" label="What the student is told" value={summary} onChange={setSummary} rows={5} maxLength={3000} hint="Describe the matter neutrally and what you ask the student to respond to." />
      <DateField id="cd-deadline" label="Response deadline (optional)" value={deadline} onChange={setDeadline} hint="Today or later. A late response is still accepted and flagged." />
      {p.evidence.length > 0 && (
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Share evidence with the student (optional)</legend>
          {p.evidence.map((d) => (
            <div key={d.id} className="flex items-center gap-2">
              <Checkbox id={`share-${d.id}`} checked={shared.includes(d.id)} onCheckedChange={(v) => setShared((s) => (v ? [...s, d.id] : s.filter((x) => x !== d.id)))} />
              <Label htmlFor={`share-${d.id}`} className="font-normal">{d.fileName}</Label>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Evidence you do not tick stays hidden from the student.</p>
        </fieldset>
      )}
    </ActionDialog>
  );
}

function DecisionDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void; revising: boolean; confirmedAllowed: boolean }) {
  const [finding, setFinding] = useState<ConductFinding | "">("");
  const [rationale, setRationale] = useState("");
  const [reason, setReason] = useState("");
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title={p.revising ? "Replace the recorded decision" : "Record the decision"} description="This is the institution's finding. It is recorded under your name, kept in the case history, and is not communicated to the student until you do so explicitly." submitLabel="Record decision" disabled={!finding || rationale.trim().length < 10 || (p.revising && !reason.trim())} onSubmit={async () => { await post(p.caseId, "decision", { finding, rationale, revisionReason: reason || undefined }); setRationale(""); setReason(""); return "Decision recorded."; }}>
      <Field id="cd-finding" label="Finding" hint={p.confirmedAllowed ? undefined : "Confirming requires that the student was invited to respond and has responded or the deadline has passed."}>
        <Select value={finding} onValueChange={(v) => setFinding(v as ConductFinding)}>
          <SelectTrigger id="cd-finding" className="w-full"><SelectValue placeholder="Select a finding" /></SelectTrigger>
          <SelectContent>{FINDINGS.map((f) => <SelectItem key={f} value={f}>{FINDING_LABELS[f]}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <TextField id="cd-rationale" label="Rationale" value={rationale} onChange={setRationale} rows={5} maxLength={4000} />
      {p.revising && <TextField id="cd-reason" label="Reason for replacing the earlier decision" value={reason} onChange={setReason} rows={2} maxLength={1000} />}
    </ActionDialog>
  );
}

function FormalActionDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [kind, setKind] = useState<(typeof ACTION_KINDS)[number]>("FORMAL_WARNING");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState<Date | undefined>();
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Record a formal action" description="This only records what the institution decided. Nothing is applied automatically to marks, attendance, access or academic status." submitLabel="Record action" disabled={description.trim().length < 5} onSubmit={async () => { await post(p.caseId, "action", { kind, description, effectiveDate: date ? toDateString(date) : null }); setDescription(""); return "Formal action recorded."; }}>
      <Field id="cd-action-kind" label="Action">
        <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)}>
          <SelectTrigger id="cd-action-kind" className="w-full"><SelectValue /></SelectTrigger>
          <SelectContent>{ACTION_KINDS.map((k) => <SelectItem key={k} value={k}>{ACTION_LABELS[k]}</SelectItem>)}</SelectContent>
        </Select>
      </Field>
      <TextField id="cd-action-desc" label="Details" value={description} onChange={setDescription} rows={4} maxLength={3000} />
      <DateField id="cd-action-date" label="Effective date (optional)" value={date} onChange={setDate} />
    </ActionDialog>
  );
}

function CommunicateDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [message, setMessage] = useState("");
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Communicate the outcome to the student" description="The student will see the finding, any formal action and this message, plus any decision documents. They will not see your rationale or internal notes. This cannot be undone." submitLabel="Communicate to student" disabled={message.trim().length < 5} onSubmit={async () => { await post(p.caseId, "communicate", { message }); setMessage(""); return "The outcome has been communicated to the student."; }}>
      <TextField id="cd-message" label="Message to the student" value={message} onChange={setMessage} rows={5} maxLength={3000} />
    </ActionDialog>
  );
}

function CloseDialog(p: { caseId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [remarks, setRemarks] = useState("");
  return (
    <ActionDialog open={p.open} onOpenChange={p.onOpenChange} title="Close this case" description="The finding and the full history are kept. A closed case can no longer be changed." submitLabel="Close case" onSubmit={async () => { await post(p.caseId, "close", { remarks: remarks || undefined }); return "Case closed."; }}>
      <TextField id="cd-close" label="Closing remarks (optional)" value={remarks} onChange={setRemarks} rows={3} maxLength={1000} />
    </ActionDialog>
  );
}

type Which = "note" | "assign" | "request" | "decision" | "action" | "communicate" | "close" | null;

export interface WorkflowProps {
  caseId: string;
  status: ConductCaseStatus;
  permissions: CasePermissions;
  reviewerId: string | null;
  hasRequests: boolean;
  /** Latest recorded decision has been communicated to the student. */
  communicated: boolean;
  evidence: { id: string; fileName: string }[];
}

/** Only the steps the case is ready for, and the viewer may take, are offered. The server enforces every rule again. */
export function WorkflowActions(p: WorkflowProps) {
  const router = useRouter();
  const [which, setWhich] = useState<Which>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { permissions: perm, status } = p;
  const decided = status === "CONFIRMED" || status === "NOT_SUBSTANTIATED" || status === "INCONCLUSIVE";

  async function run(key: string, path: string, done: string) {
    setBusy(key);
    try {
      await post(p.caseId, path);
      toast.success(done);
      router.refresh();
    } catch (err) {
      toast.error(errorMessage(err, "The action could not be completed"));
    } finally {
      setBusy(null);
    }
  }

  const button = (key: string, label: string, Icon: LucideIcon, onClick: () => void, variant: "default" | "outline" = "outline") => (
    <Button key={key} type="button" variant={variant} onClick={onClick} disabled={busy !== null}>{busy === key ? <Loader2 className="animate-spin" /> : <Icon />} {label}</Button>
  );

  const buttons = [
    perm.review && status === "REPORTED" && button("start", "Start review", ClipboardCheck, () => void run("start", "start-review", "Review started."), "default"),
    perm.assign && button("assign", p.reviewerId ? "Change reviewer" : "Assign reviewer", UserCheck, () => setWhich("assign")),
    perm.review && status !== "REPORTED" && button("note", "Add note", StickyNote, () => setWhich("note")),
    perm.review && ["UNDER_REVIEW", "RESPONSE_RECEIVED", "DECISION_PENDING"].includes(status) && button("request", p.hasRequests ? "Request more information" : "Request student response", MessageSquarePlus, () => setWhich("request")),
    perm.review && ["UNDER_REVIEW", "RESPONSE_RECEIVED", "AWAITING_RESPONSE"].includes(status) && button("ready", "Mark ready for decision", Check, () => void run("ready", "ready", "Marked ready for decision.")),
    perm.decide && (status === "DECISION_PENDING" || (decided && !p.communicated)) && button("decision", decided ? "Replace decision" : "Record decision", Gavel, () => setWhich("decision"), status === "DECISION_PENDING" ? "default" : "outline"),
    perm.decide && status === "CONFIRMED" && !p.communicated && button("action", "Record formal action", FileWarning, () => setWhich("action")),
    perm.decide && decided && !p.communicated && p.hasRequests && button("communicate", "Communicate to student", Mail, () => setWhich("communicate")),
    perm.decide && decided && (status !== "CONFIRMED" || p.communicated) && button("close", "Close case", Lock, () => setWhich("close")),
  ].filter(Boolean);

  if (!buttons.length) return <p className="p-4 text-sm text-muted-foreground">No actions are available to you for this case at its current stage.</p>;
  const close = (v: boolean) => !v && setWhich(null);
  return (
    <div className="flex flex-wrap gap-2 p-4">
      {buttons}
      <NoteDialog caseId={p.caseId} open={which === "note"} onOpenChange={close} />
      <AssignDialog caseId={p.caseId} open={which === "assign"} onOpenChange={close} current={p.reviewerId} />
      <RequestDialog caseId={p.caseId} open={which === "request"} onOpenChange={close} evidence={p.evidence} />
      <DecisionDialog caseId={p.caseId} open={which === "decision"} onOpenChange={close} revising={decided} confirmedAllowed={p.hasRequests} />
      <FormalActionDialog caseId={p.caseId} open={which === "action"} onOpenChange={close} />
      <CommunicateDialog caseId={p.caseId} open={which === "communicate"} onOpenChange={close} />
      <CloseDialog caseId={p.caseId} open={which === "close"} onOpenChange={close} />
    </div>
  );
}
