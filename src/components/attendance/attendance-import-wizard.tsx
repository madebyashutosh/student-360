"use client";

import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiUpload } from "@/lib/api/client";
import { downloadText } from "@/lib/import/report";
import {
  ATTENDANCE_IMPORT_LIMITS,
  IMPORT_COLUMNS,
  type AttendanceOptions,
  type ImportOutcome,
  type ImportPreview,
  type ImportRowReport,
} from "@/modules/attendance/shared";
import { ContextPicker, emptyContext, type PickedContext } from "./context-picker";

const ROW_STATUS: Record<ImportRowReport["status"], { label: string; status: "success" | "error" | "warning" }> = {
  valid: { label: "Valid", status: "success" },
  invalid: { label: "Invalid", status: "error" },
  duplicate: { label: "Duplicate", status: "warning" },
};

const message = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

/** Escapes CSV and neutralises spreadsheet formulas (a leading = + - @ would execute in Excel). */
function cell(value: string): string {
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function errorReport(preview: ImportPreview): string {
  const headers = IMPORT_COLUMNS.map((c) => c.header);
  const lines = [["Row", "Result", "Problems", ...headers].map(cell).join(",")];
  for (const row of preview.rows) {
    if (row.status === "valid") continue;
    lines.push([String(row.row), ROW_STATUS[row.status].label, row.errors.join("; "), ...headers.map((h) => row.cells[h] ?? "")].map(cell).join(","));
  }
  return `\uFEFF${lines.join("\r\n")}`;
}

export function AttendanceImportWizard({ options }: { options: AttendanceOptions }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [ctx, setCtx] = useState<PickedContext>(() => emptyContext(options));
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [onlyProblems, setOnlyProblems] = useState(true);
  const [busy, setBusy] = useState<"preview" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const ready = ctx.academicYear && ctx.batchId && ctx.divisionId && ctx.semester && file;

  function form() {
    const f = new FormData();
    f.set("academicYear", ctx.academicYear);
    f.set("semester", ctx.semester);
    f.set("batchId", ctx.batchId);
    f.set("divisionId", ctx.divisionId);
    if (file) f.set("file", file);
    return f;
  }

  async function run(kind: "preview" | "commit") {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "preview") {
        setOutcome(null);
        setPreview(await apiUpload<ImportPreview>("/api/v1/attendance/imports/preview", form()));
      } else {
        const result = await apiUpload<ImportOutcome>("/api/v1/attendance/imports/commit", form());
        setOutcome(result);
        setPreview(result.preview);
        toast.success(`Imported ${result.imported} attendance record(s) in ${result.sessionsCreated} session(s)`);
      }
    } catch (err) {
      setError(message(err, kind === "preview" ? "The file could not be checked" : "The import failed. Nothing was saved."));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setOutcome(null);
    setError(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  const rows = preview ? (onlyProblems ? preview.rows.filter((r) => r.status !== "valid") : preview.rows) : [];
  const problems = preview ? preview.invalid + preview.duplicates : 0;

  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-lg border bg-card p-4">
        <h2 className="text-sm font-semibold">1. Choose the class group</h2>
        <ContextPicker options={options} value={ctx} onChange={(next) => { setCtx(next); setPreview(null); setOutcome(null); }} withSubject={false} />
        <p className="text-xs text-muted-foreground">The year, semester, batch and division are not columns in the file. Every row in the file is checked against this choice.</p>

        <h2 className="pt-2 text-sm font-semibold">2. Upload the file</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" asChild>
            <a href="/api/v1/attendance/imports/template?format=xlsx" download><Download /> Excel template</a>
          </Button>
          <Button variant="outline" asChild>
            <a href="/api/v1/attendance/imports/template?format=csv" download><Download /> CSV template</a>
          </Button>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="attendance-file">Attendance file (.xlsx or .csv, up to {ATTENDANCE_IMPORT_LIMITS.maxBytes / 1024 / 1024} MB and {ATTENDANCE_IMPORT_LIMITS.maxRows.toLocaleString()} rows)</Label>
          <input
            ref={fileInput}
            id="attendance-file"
            type="file"
            accept=".xlsx,.csv"
            onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setOutcome(null); }}
            className="block w-full max-w-md rounded-md border bg-background px-3 py-1.5 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium"
          />
        </div>
        <Button onClick={() => run("preview")} disabled={!ready || busy !== null}>
          {busy === "preview" ? <Loader2 className="animate-spin" /> : <Upload />} Check file
        </Button>
      </section>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Import problem</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {preview && preview.blocking.length > 0 && (
        <Alert variant="destructive">
          <AlertTitle>The file cannot be imported as it is</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">{preview.blocking.map((b) => <li key={b}>{b}</li>)}</ul>
          </AlertDescription>
        </Alert>
      )}

      {outcome && (
        <Alert variant="success">
          <AlertTitle className="flex items-center gap-1.5"><CheckCircle2 className="size-4" /> Import complete</AlertTitle>
          <AlertDescription>
            {outcome.imported} record(s) saved in {outcome.sessionsCreated} submitted session(s). {outcome.skipped > 0 ? `${outcome.skipped} row(s) were not imported; download the report below to fix them. ` : ""}
            <Link href="/attendance/mark" className="underline">Open Mark attendance</Link> to review sessions.
          </AlertDescription>
        </Alert>
      )}

      {preview && preview.blocking.length === 0 && (
        <section className="rounded-lg border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold"><FileSpreadsheet className="size-4" /> {outcome ? "Result" : "3. Preview"} · {preview.fileName}</h2>
            <label className="flex items-center gap-2 text-xs">
              <Checkbox checked={onlyProblems} onCheckedChange={(v) => setOnlyProblems(v === true)} /> Show only rows with problems
            </label>
          </div>
          <dl className="grid grid-cols-2 divide-x divide-y border-b sm:grid-cols-5 sm:divide-y-0">
            {[
              ["Rows in file", preview.total],
              ["Valid", preview.valid],
              ["Invalid", preview.invalid],
              ["Duplicates", preview.duplicates],
              ["Sessions to create", preview.newSessions],
            ].map(([label, value]) => (
              <div key={label} className="px-4 py-2.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="max-h-96 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow><TableHead className="w-16">Row</TableHead><TableHead>Student ID</TableHead><TableHead>Subject</TableHead><TableHead>Date</TableHead><TableHead>Result</TableHead><TableHead>Problems</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {rows.slice(0, 500).map((r) => (
                  <TableRow key={r.row}>
                    <TableCell className="tabular-nums">{r.row}</TableCell>
                    <TableCell className="font-mono text-xs">{r.studentId || "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{r.subjectCode || "—"}</TableCell>
                    <TableCell>{r.date || "—"}</TableCell>
                    <TableCell><StatusBadge status={ROW_STATUS[r.status].status}>{ROW_STATUS[r.status].label}</StatusBadge></TableCell>
                    <TableCell className="max-w-96 whitespace-normal text-xs">{r.errors.join("; ") || "—"}</TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 && <TableRow><TableCell colSpan={6} className="text-center text-muted-foreground">{onlyProblems ? "No problems found." : "No rows."}</TableCell></TableRow>}
              </TableBody>
            </Table>
          </div>
          {rows.length > 500 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">Showing the first 500 rows. Download the report for all of them.</p>}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3">
            <div className="flex gap-2">
              {problems > 0 && (
                <Button variant="outline" onClick={() => downloadText("attendance-import-errors.csv", errorReport(preview))}>
                  <Download /> Download error report
                </Button>
              )}
              <Button variant="ghost" onClick={reset}>Start over</Button>
            </div>
            {!outcome && (
              <div className="flex items-center gap-3">
                <p className="max-w-md text-xs text-muted-foreground">
                  {preview.newSessions === 0
                    ? "Nothing can be imported yet. Fix the rows above and check the file again."
                    : problems > 0
                      ? `${preview.valid} valid row(s) will be saved. ${problems} row(s) will be skipped and stay in the report.`
                      : "Sessions are saved as submitted and count immediately. Imports never change existing sessions."}
                </p>
                <Button onClick={() => run("commit")} disabled={busy !== null || preview.newSessions === 0}>
                  {busy === "commit" && <Loader2 className="animate-spin" />} Import {preview.valid} row(s)
                </Button>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
