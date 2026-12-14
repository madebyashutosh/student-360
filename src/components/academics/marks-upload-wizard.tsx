"use client";

import { Download, FileSpreadsheet, Upload } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest, apiUpload } from "@/lib/api/client";
import { downloadText } from "@/lib/import/report";
import { formatDateTime } from "@/lib/utils";
import { invalidRowsCsv } from "@/modules/academics/import-validate";
import {
  IMPORT_FIELDS,
  MARKS_IMPORT_LIMITS,
  type ExaminationView,
  type ImportMapping,
  type ImportRowReport,
  type ImportValidation,
  type MarksImportStage,
  type MarksImportSummary,
} from "@/modules/academics/shared";

const NONE = "__none__";
type Step = "select" | "mapping" | "preview" | "done";
const STEPS: { id: Step; label: string }[] = [
  { id: "select", label: "1. Upload" },
  { id: "mapping", label: "2. Map columns" },
  { id: "preview", label: "3. Validate & preview" },
  { id: "done", label: "4. Import" },
];

const ROW_STATUS: Record<ImportRowReport["status"], { label: string; status: "success" | "error" | "warning" | "info" }> = {
  valid: { label: "Valid", status: "success" },
  invalid: { label: "Invalid", status: "error" },
  missing_student: { label: "Missing student", status: "error" },
  duplicate: { label: "Duplicate", status: "warning" },
  published: { label: "Already published", status: "warning" },
};

const examLabel = (e: ExaminationView) => `${e.name} · ${e.departmentName} · ${e.programName} ${e.admissionYear} · Sem ${e.semester} (${e.academicYear})`;
const message = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

export function MarksUploadWizard({ examinations, imports }: { examinations: ExaminationView[]; imports: MarksImportSummary[] }) {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<Step>("select");
  const [examId, setExamId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [staged, setStaged] = useState<MarksImportStage | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [replaceDrafts, setReplaceDrafts] = useState(false);
  const [validation, setValidation] = useState<ImportValidation | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ imported: number; replacedDrafts: number } | null>(null);

  function reset() {
    setStep("select");
    setFile(null);
    setStaged(null);
    setMapping({});
    setValidation(null);
    setReplaceDrafts(false);
    setResult(null);
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  async function upload() {
    if (!file || !examId) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.set("examinationId", examId);
      form.set("file", file);
      const stage = await apiUpload<MarksImportStage>("/api/v1/academics/imports", form);
      setStaged(stage);
      setMapping(stage.suggestedMapping);
      setStep("mapping");
    } catch (err) {
      setError(message(err, "Could not read the file"));
    } finally {
      setBusy(false);
    }
  }

  async function validate() {
    if (!staged) return;
    setBusy(true);
    setError(null);
    try {
      setValidation(await apiRequest<ImportValidation>(`/api/v1/academics/imports/${staged.id}/validate`, "POST", { mapping, replaceDrafts }));
      setStep("preview");
    } catch (err) {
      setError(message(err, "Could not validate the file"));
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!staged) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await apiRequest<{ imported: number; replacedDrafts: number }>(`/api/v1/academics/imports/${staged.id}/commit`, "POST", { mapping, replaceDrafts });
      setResult(outcome);
      setStep("done");
      toast.success(`Imported ${outcome.imported} draft result(s)`);
      router.refresh();
    } catch (err) {
      setError(message(err, "The import failed. Nothing was saved."));
    } finally {
      setBusy(false);
    }
  }

  const visibleRows = validation ? (onlyProblems ? validation.rows.filter((r) => r.status !== "valid") : validation.rows).slice(0, 200) : [];
  const currentIndex = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="space-y-6">
      <ol className="flex flex-wrap gap-2 text-xs" aria-label="Upload progress">
        {STEPS.map((s, i) => (
          <li key={s.id} aria-current={i === currentIndex ? "step" : undefined} className={i === currentIndex ? "rounded-md bg-informational/15 px-2 py-1 font-semibold text-informational" : "rounded-md px-2 py-1 text-muted-foreground"}>
            {s.label}
          </li>
        ))}
      </ol>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Something needs attention</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {step === "select" && (
        <section className="space-y-4 rounded-lg border bg-card p-4">
          {examinations.length === 0 ? (
            <EmptyState icon={FileSpreadsheet} title="No examinations yet" description="Create an examination for the school, department, program and semester first." action={<Button asChild><Link href="/academics/examinations">Create examination</Link></Button>} />
          ) : (
            <>
              <div className="space-y-1.5">
                <Label>Examination (school · department · program · semester)</Label>
                <Select value={examId} onValueChange={setExamId}>
                  <SelectTrigger className="w-full max-w-2xl"><SelectValue placeholder="Select an examination" /></SelectTrigger>
                  <SelectContent>{examinations.map((e) => <SelectItem key={e.id} value={e.id}>{examLabel(e)}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button variant="outline" size="sm" asChild={!!examId} disabled={!examId}>
                  {examId ? <a href={`/api/v1/academics/imports/template?examinationId=${examId}&format=xlsx`}><Download /> Excel template</a> : <span><Download /> Excel template</span>}
                </Button>
                <Button variant="outline" size="sm" asChild={!!examId} disabled={!examId}>
                  {examId ? <a href={`/api/v1/academics/imports/template?examinationId=${examId}&format=csv`}><Download /> CSV template</a> : <span><Download /> CSV template</span>}
                </Button>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="marks-file">Marks file (.xlsx or .csv, up to {MARKS_IMPORT_LIMITS.maxRows.toLocaleString()} rows / {MARKS_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB)</Label>
                <input
                  id="marks-file"
                  ref={fileInput}
                  type="file"
                  accept=".xlsx,.csv"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  className="block w-full max-w-2xl rounded-md border bg-background p-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1 file:text-sm focus-visible:ring-2 focus-visible:ring-ring"
                />
                <p className="text-xs text-muted-foreground">Legacy .xls files are not supported; save them as .xlsx or .csv first.</p>
              </div>
              <Button onClick={upload} disabled={busy || !file || !examId}><Upload /> {busy ? "Reading file…" : "Upload and continue"}</Button>
            </>
          )}
        </section>
      )}

      {step === "mapping" && staged && (
        <section className="space-y-4 rounded-lg border bg-card p-4">
          <p className="text-sm"><strong>{staged.fileName}</strong> · {staged.rowCount.toLocaleString()} data rows. Match the file&apos;s columns to the required fields.</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {IMPORT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1.5">
                <Label>{f.label}{f.required ? " *" : " (optional)"}</Label>
                <Select value={mapping[f.key] ?? NONE} onValueChange={(v) => setMapping((m) => ({ ...m, [f.key]: v === NONE ? undefined : v }))}>
                  <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>Not in file</SelectItem>
                    {staged.headers.map((h) => <SelectItem key={h} value={h}>{h}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ))}
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow>{staged.headers.map((h) => <TableHead key={h}>{h}</TableHead>)}</TableRow></TableHeader>
              <TableBody>
                {staged.sample.map((r, i) => <TableRow key={i}>{staged.headers.map((h, c) => <TableCell key={h}>{r[c]}</TableCell>)}</TableRow>)}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="replace-drafts" checked={replaceDrafts} onCheckedChange={(v) => setReplaceDrafts(v === true)} />
            <Label htmlFor="replace-drafts" className="font-normal">Replace existing unpublished (draft) marks for the same student and subject. Published results are never overwritten.</Label>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={reset} disabled={busy}>Start over</Button>
            <Button onClick={validate} disabled={busy}>{busy ? "Validating…" : "Validate file"}</Button>
          </div>
        </section>
      )}

      {step === "preview" && validation && (
        <section className="space-y-4 rounded-lg border bg-card p-4">
          {validation.blocking.length > 0 && (
            <Alert variant="destructive"><AlertTitle>Fix the column mapping</AlertTitle><AlertDescription>{validation.blocking.join(" ")}</AlertDescription></Alert>
          )}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {[
              ["Total rows", validation.total],
              ["Valid", validation.valid],
              ["Invalid", validation.invalid],
              ["Duplicates", validation.duplicates],
              ["Missing students", validation.missingStudents],
              ["Already published", validation.published],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-xl font-semibold tabular-nums">{value}</dd></div>
            ))}
          </dl>
          {validation.replacesDrafts > 0 && <p className="text-sm text-muted-foreground">{validation.replacesDrafts} existing draft result(s) will be replaced.</p>}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2">
              <Checkbox id="only-problems" checked={onlyProblems} onCheckedChange={(v) => setOnlyProblems(v === true)} />
              <Label htmlFor="only-problems" className="font-normal">Show only rows with problems</Label>
            </div>
            {validation.total - validation.valid > 0 && staged && (
              <Button variant="outline" size="sm" onClick={() => downloadText(`invalid-rows-${staged.fileName.replace(/\.[^.]+$/, "")}.csv`, `\uFEFF${invalidRowsCsv(staged.headers, validation.rows)}`)}>
                <Download /> Download invalid rows
              </Button>
            )}
          </div>
          <div className="max-h-96 overflow-auto rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Row</TableHead><TableHead>Student</TableHead><TableHead>Subject</TableHead><TableHead>Status</TableHead><TableHead>Details</TableHead></TableRow></TableHeader>
              <TableBody>
                {visibleRows.map((r) => (
                  <TableRow key={r.row}>
                    <TableCell>{r.row}</TableCell>
                    <TableCell className="font-mono text-xs">{r.studentId}</TableCell>
                    <TableCell className="font-mono text-xs">{r.subjectCode}</TableCell>
                    <TableCell><StatusBadge status={ROW_STATUS[r.status].status}>{ROW_STATUS[r.status].label}</StatusBadge></TableCell>
                    <TableCell className="max-w-md whitespace-normal text-xs">{r.errors.join("; ")}</TableCell>
                  </TableRow>
                ))}
                {visibleRows.length === 0 && <TableRow><TableCell colSpan={5} className="text-center text-muted-foreground">No rows to show</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {validation.rows.length > visibleRows.length && <p className="text-xs text-muted-foreground">Showing the first {visibleRows.length} rows. The invalid-rows download contains every problem row.</p>}
          <p className="text-sm text-muted-foreground">Only the {validation.valid} valid row(s) will be imported, as <strong>draft</strong> results. Nothing becomes visible to students until it is published.</p>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setStep("mapping")} disabled={busy}>Back to mapping</Button>
            <Button onClick={commit} disabled={busy || validation.valid === 0 || validation.blocking.length > 0}>{busy ? "Importing…" : `Import ${validation.valid} valid row(s)`}</Button>
          </div>
        </section>
      )}

      {step === "done" && result && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <Alert variant="success"><AlertTitle>Import complete</AlertTitle><AlertDescription>{result.imported} result(s) imported as drafts{result.replacedDrafts ? ` (${result.replacedDrafts} replaced earlier drafts)` : ""}. Review and publish them to make them visible to students.</AlertDescription></Alert>
          <div className="flex gap-2">
            <Button asChild><Link href="/academics/examinations">Review &amp; publish</Link></Button>
            <Button variant="outline" onClick={reset}>Upload another file</Button>
          </div>
        </section>
      )}

      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Import history</h2>
        {imports.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No marks have been uploaded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>File</TableHead><TableHead>Examination</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Rows</TableHead><TableHead className="text-right">Imported</TableHead><TableHead>Uploaded by</TableHead><TableHead>Uploaded</TableHead></TableRow></TableHeader>
              <TableBody>
                {imports.map((i) => (
                  <TableRow key={i.id}>
                    <TableCell className="max-w-48 truncate">{i.fileName}</TableCell>
                    <TableCell className="max-w-64 truncate">{i.examinationLabel}</TableCell>
                    <TableCell><StatusBadge status={i.status === "IMPORTED" ? "success" : "neutral"}>{i.status === "IMPORTED" ? "Imported" : "Not imported"}</StatusBadge></TableCell>
                    <TableCell className="text-right">{i.rowCount}</TableCell>
                    <TableCell className="text-right">{i.importedCount}</TableCell>
                    <TableCell>{i.uploadedBy}</TableCell>
                    <TableCell>{formatDateTime(i.uploadedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
