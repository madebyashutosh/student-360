"use client";

import { HelpHint } from "@/components/shared/help-hint";
import { Download, FileSpreadsheet, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { apiUpload } from "@/lib/api/client";
import { buildErrorReport, downloadText } from "@/lib/import/report";
import { IMPORT_LIMITS, type ImportCommitResult, type ImportPreview, type ImportRowOutcome } from "@/lib/import/types";
import { cn } from "@/lib/utils";

interface Props {
  /** Singular noun used in copy, e.g. "student". */
  noun: string;
  /** Import endpoint (multipart POST); the template lives at `${endpoint}/template`. */
  endpoint: string;
  /** Where the user can add the records one by one, referenced in the "limit" hint. */
  addLabel: string;
}

type Step = "select" | "checking" | "preview" | "importing" | "done";

function fileForm(file: File, mode: "preview" | "commit", rows?: number[]) {
  const form = new FormData();
  form.set("file", file);
  form.set("mode", mode);
  if (rows) form.set("rows", JSON.stringify(rows));
  return form;
}

/** Download template → upload → preview with row-level errors → confirm → batched import → summary. */
export function BulkImportDialog({ noun, endpoint, addLabel }: Props) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<Step>("select");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [outcomes, setOutcomes] = useState<ImportRowOutcome[]>([]);
  const [progress, setProgress] = useState(0);
  const [stopped, setStopped] = useState<string | null>(null);

  const busy = step === "checking" || step === "importing";

  function reset() {
    setStep("select");
    setFile(null);
    setPreview(null);
    setError(null);
    setOnlyErrors(false);
    setOutcomes([]);
    setProgress(0);
    setStopped(null);
    if (input.current) input.current.value = "";
  }

  function onOpenChange(next: boolean) {
    if (!next && busy) return; // never abandon a running import
    const finished = step === "done" && outcomes.some((o) => o.status === "created");
    setOpen(next);
    if (!next) {
      if (finished) router.refresh();
      reset();
    }
  }

  async function choose(selected: File | undefined) {
    if (!selected) return;
    setError(null);
    if (!selected.name.toLowerCase().endsWith(".xlsx")) return setError("Only .xlsx files are supported. Download the sample file to get started.");
    if (selected.size > IMPORT_LIMITS.maxBytes) return setError(`The file is larger than ${IMPORT_LIMITS.maxBytes / 1024 / 1024} MB. Split it into smaller files.`);
    setFile(selected);
    setStep("checking");
    try {
      setPreview(await apiUpload<ImportPreview>(endpoint, fileForm(selected, "preview")));
      setStep("preview");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read the file");
      setFile(null);
      setStep("select");
    } finally {
      if (input.current) input.current.value = "";
    }
  }

  async function runImport() {
    if (!file || !preview) return;
    const valid = preview.rows.filter((r) => r.errors.length === 0).map((r) => r.row);
    const labels = new Map(preview.rows.map((r) => [r.row, r.label]));
    setStep("importing");
    setOutcomes([]);
    setProgress(0);
    setStopped(null);
    const collected: ImportRowOutcome[] = [];
    for (let i = 0; i < valid.length; i += IMPORT_LIMITS.batchSize) {
      const chunk = valid.slice(i, i + IMPORT_LIMITS.batchSize);
      try {
        const result = await apiUpload<ImportCommitResult>(endpoint, fileForm(file, "commit", chunk));
        collected.push(...result.outcomes);
      } catch (err) {
        const message = err instanceof Error ? err.message : "The request failed";
        setStopped(message);
        // Unprocessed rows are reported, never dropped; re-uploading is safe because existing records are rejected.
        for (const row of valid.slice(i)) {
          collected.push({ row, label: labels.get(row) ?? `Row ${row}`, status: "failed", error: `Not imported: ${message}` });
        }
        break;
      }
      setOutcomes([...collected]);
      setProgress(Math.round(((i + chunk.length) / valid.length) * 100));
    }
    setOutcomes(collected);
    setStep("done");
    const created = collected.filter((o) => o.status === "created").length;
    if (created > 0) toast.success(`${created} ${noun}${created === 1 ? "" : "s"} imported`);
  }

  const created = outcomes.filter((o) => o.status === "created").length;
  const failedAtImport = outcomes.filter((o) => o.status === "failed");
  const rowsShown = preview ? (onlyErrors ? preview.rows.filter((r) => r.errors.length > 0) : preview.rows) : [];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm" variant="outline" className="h-8">
          <Upload /> Bulk add
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[90vh] flex-col gap-4 sm:max-w-4xl" onInteractOutside={(e) => busy && e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Bulk add {noun}s from Excel</DialogTitle>
          <DialogDescription>
            Download the sample, fill it in, upload it and review the preview. Nothing is created until you confirm.{" "}
            <HelpHint to={noun === "student" ? "structureImport" : "users"} />
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto">
          {(step === "select" || step === "checking") && (
            <>
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>Download the sample Excel file. The Instructions sheet explains every column.</li>
                <li>Fill in one {noun} per row (up to {IMPORT_LIMITS.maxRows.toLocaleString()} rows, {IMPORT_LIMITS.maxBytes / 1024 / 1024} MB).</li>
                <li>Upload the file. Every row is checked and any problem is shown before importing.</li>
              </ol>
              <Button variant="outline" size="sm" asChild>
                <a href={`${endpoint}/template`} download>
                  <Download /> Download sample Excel
                </a>
              </Button>
              {error && (
                <Alert variant="destructive">
                  <AlertTitle>Could not use this file</AlertTitle>
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              )}
              <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-8 text-center">
                <FileSpreadsheet className="size-8 text-muted-foreground" aria-hidden />
                <p className="text-sm text-muted-foreground">
                  {step === "checking" ? `Checking ${file?.name ?? "file"}…` : "Choose the completed .xlsx file"}
                </p>
                <input
                  ref={input}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="sr-only"
                  aria-label="Excel file to import"
                  onChange={(e) => void choose(e.target.files?.[0])}
                  disabled={busy}
                />
                <Button size="sm" onClick={() => input.current?.click()} disabled={busy}>
                  <Upload /> {step === "checking" ? "Checking…" : "Choose file"}
                </Button>
                <p className="text-xs text-muted-foreground">Need to add just one? Use {addLabel}.</p>
              </div>
            </>
          )}

          {step === "preview" && preview && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-medium">{file?.name}</span>
                <StatusBadge status="neutral">{preview.total} rows</StatusBadge>
                <StatusBadge status="success">{preview.valid} ready</StatusBadge>
                {preview.invalid > 0 && <StatusBadge status="error">{preview.invalid} with errors</StatusBadge>}
              </div>
              {preview.invalid > 0 && (
                <Alert variant="warning">
                  <AlertTitle>{preview.invalid} row{preview.invalid === 1 ? " has" : "s have"} problems</AlertTitle>
                  <AlertDescription>
                    {preview.valid > 0
                      ? "These rows will not be imported. You can import the valid rows now, or download the error report, fix the file and upload it again."
                      : "Nothing can be imported yet. Download the error report, fix the file and upload it again."}
                  </AlertDescription>
                </Alert>
              )}
              <PreviewTable rows={rowsShown} />
              {preview.invalid > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setOnlyErrors((v) => !v)}>
                  {onlyErrors ? "Show all rows" : "Show only rows with errors"}
                </Button>
              )}
            </>
          )}

          {step === "importing" && (
            <div className="space-y-3 py-6" role="status" aria-live="polite">
              <p className="text-sm font-medium">Importing {noun}s… {progress}%</p>
              <Progress value={progress} aria-label="Import progress" />
              <p className="text-xs text-muted-foreground">
                {created} created so far. Keep this window open until it finishes.
              </p>
            </div>
          )}

          {step === "done" && preview && (
            <>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <StatusBadge status="success">{created} imported</StatusBadge>
                {failedAtImport.length > 0 && <StatusBadge status="error">{failedAtImport.length} failed</StatusBadge>}
                {preview.invalid > 0 && <StatusBadge status="warning">{preview.invalid} skipped (errors in file)</StatusBadge>}
              </div>
              {stopped && (
                <Alert variant="destructive">
                  <AlertTitle>The import stopped early</AlertTitle>
                  <AlertDescription>{stopped}. Records already created are kept; upload the same file again to import the rest — existing records are skipped as duplicates.</AlertDescription>
                </Alert>
              )}
              {failedAtImport.length > 0 && (
                <PreviewTable
                  rows={failedAtImport.map((o) => ({ row: o.row, label: o.label, cells: {}, errors: [{ field: "Import", message: o.error ?? "Failed" }] }))}
                />
              )}
              {failedAtImport.length === 0 && preview.invalid === 0 && (
                <Alert variant="success">
                  <AlertTitle>All {created} {noun}s were created</AlertTitle>
                </Alert>
              )}
            </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {(step === "preview" || step === "done") && preview && (preview.invalid > 0 || failedAtImport.length > 0) && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => downloadText(`${noun}-import-errors.csv`, buildErrorReport(preview, outcomes))}
              >
                <Download /> Download error report
              </Button>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {step === "preview" && (
              <>
                <Button variant="outline" size="sm" onClick={reset}>Choose another file</Button>
                <Button size="sm" disabled={!preview || preview.valid === 0} onClick={() => void runImport()}>
                  Import {preview?.valid ?? 0} {noun}{preview?.valid === 1 ? "" : "s"}
                </Button>
              </>
            )}
            {step === "done" && (
              <>
                <Button variant="outline" size="sm" onClick={reset}>Import another file</Button>
                <Button size="sm" onClick={() => onOpenChange(false)}>Done</Button>
              </>
            )}
            {(step === "select") && (
              <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>Cancel</Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PreviewTable({ rows }: { rows: { row: number; label: string; errors: { field: string; message: string }[] }[] }) {
  return (
    <div className="max-h-80 overflow-auto rounded-lg border">
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-muted">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-16">Row</TableHead>
            <TableHead>Record</TableHead>
            <TableHead className="w-28">Status</TableHead>
            <TableHead>Problems</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.row} className={cn(r.errors.length > 0 && "bg-destructive/5")}>
              <TableCell className="tabular-nums">{r.row}</TableCell>
              <TableCell className="max-w-56 truncate">{r.label}</TableCell>
              <TableCell>
                {r.errors.length === 0 ? <StatusBadge status="success">Ready</StatusBadge> : <StatusBadge status="error">Error</StatusBadge>}
              </TableCell>
              <TableCell className="max-w-none whitespace-normal">
                {r.errors.length === 0 ? (
                  <span className="text-muted-foreground">—</span>
                ) : (
                  <ul className="space-y-0.5 text-sm">
                    {r.errors.map((e, i) => (
                      <li key={i}>
                        <span className="font-medium">{e.field}:</span> {e.message}
                      </li>
                    ))}
                  </ul>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
