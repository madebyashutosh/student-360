"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { DateField, Field, TextField, toDateString } from "@/components/mentoring/form-parts";
import { StudentPicker, type PickedStudent } from "@/components/mentoring/student-picker";
import { FileQueue, uploadFiles } from "@/components/shared/file-queue";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { MAX_EVIDENCE_PER_CASE, type CaseDetail } from "@/modules/conduct/shared";
import { errorMessage } from "./conduct-ui";

/** Report an incident. This creates an allegation for review; it never records a finding. */
export function ReportIncidentForm({ categories }: { categories: { id: string; name: string }[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [form, setForm] = useState({ student: null as PickedStudent | null, categoryId: "", title: "", description: "", date: undefined as Date | undefined });
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }));

  async function save() {
    const problems: Record<string, string> = {};
    if (!form.student) problems.studentId = "Select a student";
    if (!form.categoryId) problems.categoryId = "Select a category";
    if (!form.title.trim()) problems.title = "Enter a short title";
    if (form.description.trim().length < 10) problems.description = "Describe what was reported, in at least 10 characters";
    if (!form.date) problems.incidentDate = "Select the incident date";
    else if (form.date.getTime() > Date.now()) problems.incidentDate = "The incident date cannot be in the future";
    setErrors(problems);
    if (Object.keys(problems).length) return;
    setBusy(true);
    try {
      const saved = await apiRequest<CaseDetail>("/api/v1/conduct/cases", "POST", { studentId: form.student?.id, categoryId: form.categoryId, title: form.title, description: form.description, incidentDate: toDateString(form.date) });
      const failed = files.length ? await uploadFiles(`/api/v1/conduct/cases/${saved.id}/documents`, files) : [];
      if (failed.length) toast.error(`Reported, but some files were not uploaded:\n${failed.join("\n")}`);
      else toast.success("Incident reported for review.");
      router.push(`/conduct/cases/${saved.id}`);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(errorMessage(err, "The incident could not be reported"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save(); }} noValidate>
      <Alert variant="info">
        <AlertTitle>An allegation, not a finding</AlertTitle>
        <AlertDescription>The report is confidential and starts as a reported incident. The student is not told until a reviewer formally asks for their response, and nothing is decided until the institution records a decision.</AlertDescription>
      </Alert>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field id="cd-student" label="Student" hint="Search by name or institutional student ID." error={errors.studentId ?? errors.institutionalId}>
            <StudentPicker id="cd-student" scope="students" value={form.student} onChange={(s) => set({ student: s })} invalid={!!errors.studentId} />
          </Field>
        </div>
        <Field id="cd-category" label="Incident category" error={errors.categoryId}>
          <Select value={form.categoryId} onValueChange={(v) => set({ categoryId: v })}>
            <SelectTrigger id="cd-category" className="w-full" aria-invalid={!!errors.categoryId}><SelectValue placeholder="Select a category" /></SelectTrigger>
            <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
        </Field>
        <DateField id="cd-date" label="Incident date" value={form.date} onChange={(d) => set({ date: d })} error={errors.incidentDate} />
        <div className="sm:col-span-2">
          <Field id="cd-title" label="Incident title" error={errors.title}><Input id="cd-title" value={form.title} maxLength={150} onChange={(e) => set({ title: e.target.value })} aria-invalid={!!errors.title} /></Field>
        </div>
        <div className="sm:col-span-2">
          <TextField id="cd-description" label="What was reported" value={form.description} onChange={(v) => set({ description: v })} rows={6} maxLength={5000} error={errors.description} hint="Stick to what was observed or reported. Do not state conclusions." />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <p className="text-sm font-medium">Supporting evidence (optional)</p>
          <FileQueue files={files} onChange={setFiles} max={MAX_EVIDENCE_PER_CASE} label="Choose evidence files" />
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={() => router.back()} disabled={busy}>Cancel</Button>
        <Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Report incident</Button>
      </div>
    </form>
  );
}
