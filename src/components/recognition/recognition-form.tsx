"use client";

import { Loader2, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DateField, Field, TextField, toDateString, toLocalDate } from "@/components/mentoring/form-parts";
import { StudentPicker, type PickedStudent } from "@/components/mentoring/student-picker";
import { FileQueue, uploadFiles } from "@/components/shared/file-queue";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { MAX_DOCUMENTS_PER_RECORD, type CategoryView, type RecognitionView } from "@/modules/recognition/shared";
import { errorMessage } from "./recognition-ui";

const NONE = "__none__";

interface Props {
  recognition?: RecognitionView;
  /** Fixes the student when recording from a profile. */
  student?: PickedStudent;
  catalog: CategoryView[];
  departments: { id: string; name: string }[];
  onDone: (id: string) => void;
  onCancel?: () => void;
}

/** One form for recording a recognition and for editing one. The server validates everything again. */
export function RecognitionForm({ recognition, student, catalog, departments, onDone, onCancel }: Props) {
  const editing = !!recognition;
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState(() => ({
    student: student ?? (null as PickedStudent | null),
    categoryId: recognition?.category.id ?? "",
    badgeId: recognition?.badge?.id ?? "",
    title: recognition?.title ?? "",
    remarks: recognition?.remarks ?? "",
    date: toLocalDate(recognition?.recognitionDate) ?? (undefined as Date | undefined),
    departmentId: recognition?.issuingDepartment?.id ?? "",
    authority: recognition?.issuingAuthority ?? "",
  }));
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));
  const badges = catalog.find((c) => c.id === form.categoryId)?.badges ?? [];

  async function save() {
    const problems: Record<string, string> = {};
    if (!editing && !form.student) problems.studentId = "Select a student";
    if (!form.categoryId) problems.categoryId = "Select a category";
    if (!form.title.trim()) problems.title = "Enter a title";
    if (!form.date) problems.recognitionDate = "Select the recognition date";
    else if (form.date.getTime() > Date.now()) problems.recognitionDate = "The recognition date cannot be in the future";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    const body = {
      categoryId: form.categoryId,
      badgeId: form.badgeId || null,
      title: form.title,
      remarks: form.remarks,
      recognitionDate: toDateString(form.date),
      issuingDepartmentId: form.departmentId || null,
      issuingAuthority: form.authority,
      ...(editing ? {} : { studentId: form.student?.id }),
    };
    try {
      const saved = editing ? await apiRequest<RecognitionView>(`/api/v1/recognition/${recognition.id}`, "PATCH", body) : await apiRequest<RecognitionView>("/api/v1/recognition", "POST", body);
      const failed = files.length ? await uploadFiles(`/api/v1/recognition/${saved.id}/documents`, files) : [];
      if (failed.length) toast.error(`Saved, but some files were not uploaded:\n${failed.join("\n")}`);
      else toast.success(editing ? "Changes saved." : "Recognition recorded.");
      onDone(saved.id);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The recognition could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="rc-student" label="Student" hint={editing ? undefined : "Search by name or institutional student ID."} error={errors.studentId ?? errors.institutionalId}>
            {editing || student ? (
              <p className="text-sm">{(recognition?.student ?? student)?.name} <span className="font-mono text-xs text-muted-foreground">{(recognition?.student ?? student)?.institutionalId}</span></p>
            ) : (
              <StudentPicker id="rc-student" scope="students" value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />
            )}
          </Field>
        </div>
        <Field id="rc-category" label="Recognition category" error={errors.categoryId}>
          <Select value={form.categoryId} onValueChange={(v) => set({ categoryId: v, badgeId: "" })}>
            <SelectTrigger id="rc-category" className="w-full" aria-invalid={!!errors.categoryId}><SelectValue placeholder="Select a category" /></SelectTrigger>
            <SelectContent>{catalog.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <Field id="rc-badge" label="Badge (optional)" hint={form.categoryId && badges.length === 0 ? "This category has no badges." : undefined} error={errors.badgeId}>
          <Select value={form.badgeId || NONE} onValueChange={(v) => set({ badgeId: v === NONE ? "" : v })} disabled={!form.categoryId}>
            <SelectTrigger id="rc-badge" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>No badge</SelectItem>{badges.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field id="rc-title" label="Recognition title" error={errors.title}><Input id="rc-title" value={form.title} maxLength={150} onChange={(e) => set({ title: e.target.value })} aria-invalid={!!errors.title} /></Field>
        </div>
        <div className="sm:col-span-2">
          <TextField id="rc-remarks" label="Appreciation remarks (optional)" value={form.remarks} onChange={(v) => set({ remarks: v })} rows={3} maxLength={2000} error={errors.remarks} />
        </div>
        <DateField id="rc-date" label="Recognition date" value={form.date} onChange={(d) => set({ date: d })} error={errors.recognitionDate} />
        <Field id="rc-dept" label="Issuing department (optional)" error={errors.issuingDepartmentId}>
          <Select value={form.departmentId || NONE} onValueChange={(v) => set({ departmentId: v === NONE ? "" : v })}>
            <SelectTrigger id="rc-dept" className="w-full"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value={NONE}>Not a department matter</SelectItem>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <div className="sm:col-span-2">
          <Field id="rc-authority" label="Issuing authority (optional)" hint="For example Dean of Students or Sports Committee." error={errors.issuingAuthority}><Input id="rc-authority" value={form.authority} maxLength={150} onChange={(e) => set({ authority: e.target.value })} /></Field>
        </div>
        {!editing && (
          <div className="space-y-1.5 sm:col-span-2">
            <p className="text-sm font-medium">Certificate or supporting documents (optional)</p>
            <FileQueue files={files} onChange={setFiles} max={MAX_DOCUMENTS_PER_RECORD} label="Choose certificate or supporting files" />
          </div>
        )}
      </div>
      <div className="flex justify-end gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>}
        <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} {editing ? "Save changes" : "Save recognition"}</Button>
      </div>
    </form>
  );
}

/** Dialog around the form: recording from a profile, and editing an existing recognition. */
export function RecognitionDialog(props: Omit<Props, "onDone" | "onCancel">) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{props.recognition ? <Button variant="outline"><Pencil /> Edit</Button> : <Button><Plus /> Add recognition</Button>}</DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{props.recognition ? "Edit recognition" : "Recognize a student"}</DialogTitle>
          <DialogDescription>{props.recognition ? "Changes are kept in the audit log." : "Recognition is a positive institutional record shown on the student's profile."}</DialogDescription>
        </DialogHeader>
        <RecognitionForm {...props} onCancel={() => setOpen(false)} onDone={() => { setOpen(false); router.refresh(); }} />
      </DialogContent>
    </Dialog>
  );
}

/** Body of the Add Recognition page: after saving, open the new record. */
export function NewRecognitionForm({ catalog, departments }: { catalog: CategoryView[]; departments: { id: string; name: string }[] }) {
  const router = useRouter();
  return <RecognitionForm catalog={catalog} departments={departments} onDone={(id) => router.push(`/recognition/records/${id}`)} />;
}
