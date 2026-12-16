"use client";

import { CheckCircle2, Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest, apiUpload } from "@/lib/api/client";
import type { SlotPatternValue } from "@/modules/academic-operations/engine";
import type { CalendarImportPreview, DateImpact, ImportIssue, SlotView } from "@/modules/academic-operations/shared";
import { ImpactDialog, isImpact } from "./impact-dialog";
import { apiMessage } from "./ops-ui";
import { cellsToGrid, gridToCells, WeeklyGrid } from "./section-weekly-editor";

const MAX_MB = 1;

/**
 * Upload → preview → correct → apply for one section's weekly calendar. The server keeps the parse and re-validates
 * everything on apply, so the grid shown here is only a convenience for correcting cells.
 */
export function CalendarImportWizard({ open, calendarId, sectionId, sectionLabel, slots, workingDays, onClose, onDone }: {
  open: boolean;
  calendarId: string;
  sectionId: string;
  sectionLabel: string;
  slots: SlotView[];
  workingDays: number[];
  onClose: () => void;
  onDone: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const base = `/api/v1/academic-operations/calendars/${calendarId}/imports`;
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<CalendarImportPreview | null>(null);
  const [grid, setGrid] = useState<Record<string, SlotPatternValue>>({});
  const [edited, setEdited] = useState(false);
  const [issues, setIssues] = useState<ImportIssue[]>([]);
  const [impact, setImpact] = useState<DateImpact | null>(null);
  const [busy, setBusy] = useState<"preview" | "check" | "commit" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileProblems = issues.filter((i) => i.severity === "ERROR" && i.scope !== "CELLS");
  const errors = issues.filter((i) => i.severity === "ERROR");
  const canApply = !!preview?.sectionId && errors.length === 0 && busy === null;

  async function runPreview() {
    if (!file) return;
    setBusy("preview");
    setError(null);
    try {
      const form = new FormData();
      form.set("sectionId", sectionId);
      form.set("file", file);
      const result = await apiUpload<CalendarImportPreview>(`${base}/preview`, form);
      setPreview(result);
      setIssues(result.issues);
      setGrid(cellsToGrid(result.cells));
      setEdited(false);
    } catch (err) {
      setError(apiMessage(err, "The file could not be checked"));
    } finally {
      setBusy(null);
    }
  }

  async function recheck(next: Record<string, SlotPatternValue>) {
    if (!preview) return;
    setGrid(next);
    setEdited(true);
    setBusy("check");
    try {
      const result = await apiRequest<{ issues: ImportIssue[]; canCommit: boolean }>(`${base}/${preview.importId}/validate`, "POST", { cells: gridToCells(next) });
      setIssues(result.issues);
    } catch (err) {
      toast.error(apiMessage(err, "The cells could not be checked"));
    } finally {
      setBusy(null);
    }
  }

  async function commit(acknowledgeImpact = false) {
    if (!preview) return;
    setBusy("commit");
    setError(null);
    try {
      await apiRequest(`${base}/${preview.importId}/commit`, "POST", { cells: edited ? gridToCells(grid) : undefined, acknowledgeImpact });
      toast.success("Section weekly calendar imported");
      setImpact(null);
      onDone();
      onClose();
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 409 && isImpact(err.details)) setImpact(err.details.impact);
      else setError(apiMessage(err, "The import failed. Nothing was saved."));
    } finally {
      setBusy(null);
    }
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setIssues([]);
    setError(null);
    setEdited(false);
    if (input.current) input.current.value = "";
  }

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => !v && busy === null && onClose()}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">
          <DialogHeader>
            <DialogTitle>Import weekly calendar · {sectionLabel}</DialogTitle>
            <DialogDescription>Upload the Excel workbook, review what was read, correct any cell and apply. Nothing is saved until you apply.</DialogDescription>
          </DialogHeader>

          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" asChild>
                <a href={`${base}/template?sectionId=${sectionId}`} download><Download /> Excel template</a>
              </Button>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-import-file">Workbook (.xlsx, up to {MAX_MB} MB)</Label>
              <input
                ref={input}
                id="cal-import-file"
                type="file"
                accept=".xlsx"
                onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); setIssues([]); setError(null); }}
                className="block w-full max-w-md rounded-md border bg-background px-3 py-1.5 text-sm file:mr-3 file:border-0 file:bg-transparent file:text-sm file:font-medium"
              />
            </div>
            <Button onClick={runPreview} disabled={!file || busy !== null}>{busy === "preview" ? <Loader2 className="animate-spin" /> : <Upload />} Check file</Button>
          </section>

          {error && (
            <Alert variant="destructive">
              <AlertTitle>Import problem</AlertTitle>
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {preview && (
            <section className="space-y-3 rounded-lg border">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold"><FileSpreadsheet className="size-4" /> {preview.fileName}</h3>
                <span className="text-xs text-muted-foreground">
                  {preview.sectionLabel ? `Matched to ${preview.sectionLabel}` : "Not matched to a section"} · declared {preview.declared.academicYear ?? "?"}, semester {preview.declared.semester ?? "?"}
                </span>
              </div>

              {issues.length === 0 ? (
                <p className="flex items-center gap-1.5 px-4 text-sm text-success"><CheckCircle2 className="size-4" /> No problems found.</p>
              ) : (
                <div className="max-h-48 overflow-auto px-2">
                  <Table>
                    <TableHeader>
                      <TableRow><TableHead className="w-24">Level</TableHead><TableHead className="w-24">Sheet</TableHead><TableHead className="w-14">Row</TableHead><TableHead>Problem</TableHead></TableRow>
                    </TableHeader>
                    <TableBody>
                      {issues.map((i, n) => (
                        <TableRow key={n}>
                          <TableCell><StatusBadge status={i.severity === "ERROR" ? "error" : "warning"}>{i.severity === "ERROR" ? "Error" : "Warning"}</StatusBadge></TableCell>
                          <TableCell className="text-xs">{i.sheet}</TableCell>
                          <TableCell className="tabular-nums text-xs">{i.row ?? "—"}</TableCell>
                          <TableCell className="whitespace-normal text-xs">{i.message}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}

              {fileProblems.length > 0 && (
                <p className="px-4 text-xs text-destructive">The file’s section or slot definitions do not match this calendar. Fix the file (or add the slot in the calendar editor) and check it again; cells cannot be applied until then.</p>
              )}

              {preview.sectionId && (
                <div className="space-y-2 px-4 pb-3">
                  <h4 className="text-xs font-semibold uppercase text-muted-foreground">Weekly cells {edited ? "(corrected)" : ""}</h4>
                  <WeeklyGrid slots={slots} workingDays={workingDays} value={grid} onChange={recheck} disabled={busy !== null || fileProblems.length > 0} />
                </div>
              )}
            </section>
          )}

          <DialogFooter>
            <Button variant="ghost" onClick={reset} disabled={busy !== null || (!file && !preview)}>Start over</Button>
            <Button variant="outline" onClick={onClose} disabled={busy !== null}>Close</Button>
            <Button onClick={() => commit()} disabled={!canApply}>{busy === "commit" && <Loader2 className="animate-spin" />} Apply weekly calendar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <ImpactDialog pending={impact ? { impact } : null} busy={busy === "commit"} onCancel={() => setImpact(null)} onConfirm={() => commit(true)} />
    </>
  );
}
