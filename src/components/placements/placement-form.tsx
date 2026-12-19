"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Field } from "@/components/mentoring/form-parts";
import { StudentPicker, type PickedStudent } from "@/components/mentoring/student-picker";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { PLACEMENT_STATUSES, PLACEMENT_STATUS_LABELS, type PlacementStatus, type PlacementView } from "@/modules/placements/shared";
import { FileQueue, uploadFiles } from "./document-manager";
import { errorMessage } from "./placements-ui";

const MIN_YEAR = 2000;
const thisYear = new Date().getFullYear();

interface Props {
  /** Present when editing. */
  placement?: PlacementView;
  /** Fixes the student when recording from a profile. */
  student?: PickedStudent;
  /** Whether the package field is shown (the viewer holds the confidential grant). */
  canPackage?: boolean;
  onDone: (id: string) => void;
  onCancel?: () => void;
}

/** Client-side checks mirror the server rules to spare a round trip; the server validates everything again. */
function validate(f: { company: string; designation: string; offerYear: string; joiningYear: string; ctc: string; status: PlacementStatus; student: PickedStudent | null }, needStudent: boolean) {
  const errors: Record<string, string> = {};
  if (needStudent && !f.student) errors.studentId = "Select a student";
  if (!f.company.trim()) errors.companyName = "Enter the company name";
  if (!f.designation.trim()) errors.designation = "Enter the job role or designation";
  const offer = Number(f.offerYear);
  if (!Number.isInteger(offer) || offer < MIN_YEAR) errors.offerYear = `Enter a year from ${MIN_YEAR}`;
  else if (offer > thisYear + 1) errors.offerYear = "The offer year cannot be in the future";
  if (f.joiningYear.trim()) {
    const join = Number(f.joiningYear);
    if (!Number.isInteger(join) || join < MIN_YEAR) errors.joiningYear = `Enter a year from ${MIN_YEAR}`;
    else if (!errors.offerYear && join < offer) errors.joiningYear = "The joining year cannot be before the offer year";
  } else if (f.status === "JOINED") errors.joiningYear = "Enter the joining year for a student who has joined";
  if (f.ctc.trim() && !(Number(f.ctc) > 0)) errors.ctcLpa = "Enter the package in lakhs per annum, greater than zero";
  return errors;
}

/** One form for recording a placement outcome and for editing one. */
export function PlacementForm({ placement, student, canPackage = true, onDone, onCancel }: Props) {
  const editing = !!placement;
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState(() => ({
    student: student ?? (null as PickedStudent | null),
    company: placement?.companyName ?? "",
    designation: placement?.designation ?? "",
    status: (placement?.status ?? "OFFERED") as PlacementStatus,
    offerYear: String(placement?.offerYear ?? thisYear),
    joiningYear: placement?.joiningYear ? String(placement.joiningYear) : "",
    ctc: placement?.ctcLpa != null ? String(placement.ctcLpa) : "",
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    const problems = validate(form, !editing);
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    const body = {
      companyName: form.company,
      designation: form.designation,
      status: form.status,
      offerYear: Number(form.offerYear),
      joiningYear: form.joiningYear.trim() ? Number(form.joiningYear) : null,
      ...(canPackage ? { ctcLpa: form.ctc.trim() ? Number(form.ctc) : null } : {}),
      ...(editing ? {} : { studentId: form.student?.id }),
    };
    try {
      const saved = editing ? await apiRequest<PlacementView>(`/api/v1/placements/${placement.id}`, "PATCH", body) : await apiRequest<PlacementView>("/api/v1/placements", "POST", body);
      const failed = files.length ? await uploadFiles(`/api/v1/placements/${saved.id}/documents`, files) : [];
      if (failed.length) toast.error(`Saved, but some files were not uploaded:\n${failed.join("\n")}`);
      else toast.success(editing ? "Changes saved." : saved.verificationStatus === "VERIFIED" ? "Placement record saved and verified." : "Placement record saved. It is waiting for verification.");
      onDone(saved.id);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The placement record could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="pl-student" label="Student" hint={editing ? undefined : "Search by name or institutional student ID. Details are taken from the student's record."} error={errors.studentId ?? errors.institutionalId}>
            {editing ? (
              <p className="text-sm">{placement.student.name} <span className="font-mono text-xs text-muted-foreground">{placement.student.institutionalId}</span></p>
            ) : student ? (
              <p className="text-sm">{student.name} <span className="font-mono text-xs text-muted-foreground">{student.institutionalId}</span></p>
            ) : (
              <StudentPicker id="pl-student" scope="students" value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />
            )}
          </Field>
          {!editing && !student && form.student && <StudentSummary id={form.student.id} />}
        </div>
        <Field id="pl-company" label="Company name" error={errors.companyName}><Input id="pl-company" value={form.company} maxLength={150} onChange={(e) => set({ company: e.target.value })} aria-invalid={!!errors.companyName} /></Field>
        <Field id="pl-role" label="Job role or designation" error={errors.designation}><Input id="pl-role" value={form.designation} maxLength={150} onChange={(e) => set({ designation: e.target.value })} aria-invalid={!!errors.designation} /></Field>
        <Field id="pl-status" label="Placement status" error={errors.status}>
          <Select value={form.status} onValueChange={(v) => set({ status: v as PlacementStatus })}>
            <SelectTrigger id="pl-status" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent>{PLACEMENT_STATUSES.map((s) => <SelectItem key={s} value={s}>{PLACEMENT_STATUS_LABELS[s]}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field id="pl-offer" label="Offer year" error={errors.offerYear}><Input id="pl-offer" inputMode="numeric" value={form.offerYear} maxLength={4} onChange={(e) => set({ offerYear: e.target.value })} aria-invalid={!!errors.offerYear} /></Field>
        <Field id="pl-join" label={form.status === "JOINED" ? "Joining year" : "Joining year (optional)"} hint="The year the student joins, if known. Separate from the offer year." error={errors.joiningYear}><Input id="pl-join" inputMode="numeric" value={form.joiningYear} maxLength={4} onChange={(e) => set({ joiningYear: e.target.value })} aria-invalid={!!errors.joiningYear} /></Field>
        {canPackage && <Field id="pl-ctc" label="Package / CTC in lakhs per annum (optional)" hint="Confidential: visible only to authorized placement staff and the student." error={errors.ctcLpa}><Input id="pl-ctc" inputMode="decimal" value={form.ctc} maxLength={7} placeholder="e.g. 8.5" onChange={(e) => set({ ctc: e.target.value })} aria-invalid={!!errors.ctcLpa} /></Field>}
        {!editing && canPackage && (
          <div className="space-y-1.5 sm:col-span-2">
            <p className="text-sm font-medium">Offer letter or supporting documents (optional)</p>
            <FileQueue files={files} onChange={setFiles} />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Save record"}</Button>
      </div>
    </form>
  );
}

/** Confirms the student's identity from their record once one is picked; nothing is typed twice. */
function StudentSummary({ id }: { id: string }) {
  const [info, setInfo] = useState<{ id: string; text: string } | null>(null);
  useEffect(() => {
    let cancelled = false;
    apiRequest<{ department?: { name: string } | null; program?: { name: string } | null; admissionYear: number }>(`/api/v1/students/${id}`, "GET")
      .then((s) => !cancelled && setInfo({ id, text: [s.department?.name, s.program?.name, `Batch ${s.admissionYear}`].filter(Boolean).join(" · ") }))
      .catch(() => !cancelled && setInfo({ id, text: "" }));
    return () => {
      cancelled = true;
    };
  }, [id]);
  return info?.id === id && info.text ? <p className="mt-1 text-xs text-muted-foreground">{info.text}</p> : null;
}

/** Dialog around the form for recording from a profile and for editing an existing record. */
export function PlacementDialog({ placement, student, canPackage }: { placement?: PlacementView; student?: PickedStudent; canPackage?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{placement ? <Button variant="outline"><Pencil /> Edit</Button> : <Button><Plus /> Add placement</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{placement ? "Edit placement record" : "Record a placement"}</DialogTitle>
          <DialogDescription>
            {placement ? "Editing a record you cannot verify sends it back for verification. Every change is kept in the record's history." : "A student can have several offers; add each as its own record."}
          </DialogDescription>
        </DialogHeader>
        <PlacementForm placement={placement} student={student} canPackage={canPackage} onCancel={() => setOpen(false)} onDone={() => { setOpen(false); router.refresh(); }} />
      </DialogContent>
    </Dialog>
  );
}

/** Body of the Add Placement Record page: after saving, open the new record. */
export function NewPlacementForm() {
  const router = useRouter();
  return <PlacementForm onDone={(id) => router.push(`/placements/records/${id}`)} />;
}
