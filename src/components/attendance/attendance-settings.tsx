"use client";

import { Loader2, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { formatDate } from "@/lib/utils";
import {
  THRESHOLD_LEVELS,
  THRESHOLD_LEVEL_LABELS,
  type AssignmentView,
  type AttendanceOptions,
  type ThresholdLevel,
  type ThresholdView,
} from "@/modules/attendance/shared";
import { ContextPicker, emptyContext, type PickedContext } from "./context-picker";

const message = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

interface Props {
  options: AttendanceOptions;
  thresholds: ThresholdView[];
  assignments: AssignmentView[];
  faculty: { id: string; name: string; departmentId: string | null }[];
}

export function AttendanceSettings({ options, thresholds, assignments, faculty }: Props) {
  const router = useRouter();
  const { structure, subjects } = options;
  const [level, setLevel] = useState<ThresholdLevel>("INSTITUTION");
  const [scopeId, setScopeId] = useState("");
  const [percent, setPercent] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [note, setNote] = useState("");
  const [history, setHistory] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [removing, setRemoving] = useState<{ kind: "threshold" | "assignment"; id: string; label: string } | null>(null);

  const [ctx, setCtx] = useState<PickedContext>(() => emptyContext(options));
  const [facultyId, setFacultyId] = useState("");

  const scopeItems =
    level === "DEPARTMENT"
      ? structure.departments.map((d) => ({ value: d.id, label: d.name }))
      : level === "PROGRAM"
        ? structure.programs.map((p) => ({ value: p.id, label: p.name }))
        : level === "SUBJECT"
          ? subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` }))
          : [];

  const visible = history ? thresholds : thresholds.filter((t) => t.effectiveTo === null);

  async function saveThreshold() {
    setBusy(true);
    setFieldError(null);
    try {
      await apiRequest("/api/v1/attendance/thresholds", "PUT", {
        level,
        ...(level === "DEPARTMENT" ? { departmentId: scopeId } : level === "PROGRAM" ? { programId: scopeId, admissionYear: admissionYear.trim() || undefined } : level === "SUBJECT" ? { subjectId: scopeId } : {}),
        minPercent: percent,
        note: note.trim() || undefined,
      });
      toast.success("Threshold saved. Eligibility now uses it.");
      setPercent("");
      setNote("");
      router.refresh();
    } catch (err) {
      setFieldError(message(err, "The threshold could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  async function saveAssignment() {
    setBusy(true);
    try {
      await apiRequest("/api/v1/attendance/assignments", "POST", { facultyId, subjectId: ctx.subjectId, sectionId: ctx.sectionId, academicYear: ctx.academicYear });
      toast.success("Faculty assigned");
      router.refresh();
    } catch (err) {
      toast.error(message(err, "The assignment could not be saved"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!removing) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/attendance/${removing.kind === "threshold" ? "thresholds" : "assignments"}/${removing.id}`, "DELETE");
      toast.success(removing.kind === "threshold" ? "Threshold removed. It stays in the history." : "Assignment removed");
      setRemoving(null);
      router.refresh();
    } catch (err) {
      toast.error(message(err, "Could not remove this"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Eligibility thresholds</h2>
        <div className="space-y-4 p-4">
          <p className="text-sm text-muted-foreground">
            No threshold is built in. Until you set one, students show as not yet evaluated. When several apply, the most specific wins: subject, then program, then department, then institution.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="th-level">Applies to</Label>
              <Select value={level} onValueChange={(v) => { setLevel(v as ThresholdLevel); setScopeId(""); }}>
                <SelectTrigger id="th-level" className="w-full"><SelectValue /></SelectTrigger>
                <SelectContent>{THRESHOLD_LEVELS.map((l) => <SelectItem key={l} value={l}>{THRESHOLD_LEVEL_LABELS[l]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {level !== "INSTITUTION" && (
              <div className="space-y-1.5">
                <Label htmlFor="th-scope">{THRESHOLD_LEVEL_LABELS[level]}</Label>
                <Select value={scopeId} onValueChange={setScopeId}>
                  <SelectTrigger id="th-scope" className="w-full"><SelectValue placeholder={`Select ${THRESHOLD_LEVEL_LABELS[level].toLowerCase()}`} /></SelectTrigger>
                  <SelectContent>{scopeItems.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {level === "PROGRAM" && (
              <div className="space-y-1.5">
                <Label htmlFor="th-year">Admission year (optional)</Label>
                <Input id="th-year" inputMode="numeric" placeholder="All admission years" value={admissionYear} onChange={(e) => setAdmissionYear(e.target.value)} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="th-percent">Minimum attendance (%)</Label>
              <Input id="th-percent" type="number" inputMode="decimal" min={0} max={100} step="0.01" value={percent} onChange={(e) => setPercent(e.target.value)} aria-invalid={!!fieldError} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="th-note">Note (optional)</Label>
              <Input id="th-note" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder="Source of the rule" />
            </div>
          </div>
          {fieldError && <p role="alert" className="text-sm text-destructive">{fieldError}</p>}
          <Button onClick={saveThreshold} disabled={busy || percent === "" || (level !== "INSTITUTION" && !scopeId)}>
            {busy ? <Loader2 className="animate-spin" /> : <Plus />} Save threshold
          </Button>
          <p className="text-xs text-muted-foreground">Saving replaces the current value for that scope. The previous value is kept with its dates so earlier decisions can be explained.</p>
        </div>
        <div className="flex items-center justify-between border-t px-4 py-2">
          <h3 className="text-sm font-semibold">{history ? "All thresholds (with history)" : "Current thresholds"}</h3>
          <label className="flex items-center gap-2 text-xs"><Switch checked={history} onCheckedChange={setHistory} /> Show history</label>
        </div>
        {visible.length === 0 ? (
          <div className="p-4"><EmptyState icon={Plus} title="No thresholds configured" description="Set the first threshold above. Until then, no student can be classified as below threshold." /></div>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Applies to</TableHead><TableHead className="text-right">Minimum</TableHead><TableHead>Effective</TableHead><TableHead>Note</TableHead><TableHead className="w-16" /></TableRow></TableHeader>
            <TableBody>
              {visible.map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{THRESHOLD_LEVEL_LABELS[t.level]}: {t.scopeLabel}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.minPercent}%</TableCell>
                  <TableCell>
                    {formatDate(t.effectiveFrom)} – {t.effectiveTo ? formatDate(t.effectiveTo) : <StatusBadge status="success">Current</StatusBadge>}
                  </TableCell>
                  <TableCell className="max-w-48 truncate" title={t.note ?? undefined}>{t.note ?? "—"}</TableCell>
                  <TableCell className="text-right">
                    {t.effectiveTo === null && (
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove threshold for ${t.scopeLabel}`} onClick={() => setRemoving({ kind: "threshold", id: t.id, label: `${THRESHOLD_LEVEL_LABELS[t.level]}: ${t.scopeLabel}` })}>
                        <Trash2 />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <section className="rounded-lg border bg-card">
        <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Faculty assignments</h2>
        <div className="space-y-4 p-4">
          <p className="text-sm text-muted-foreground">Faculty can record attendance only for the subject and section assigned to them for an academic year.</p>
          <div className="space-y-1.5 sm:max-w-xs">
            <Label htmlFor="as-faculty">Faculty member</Label>
            <Select value={facultyId} onValueChange={setFacultyId}>
              <SelectTrigger id="as-faculty" className="w-full"><SelectValue placeholder="Select faculty" /></SelectTrigger>
              <SelectContent>{faculty.map((f) => <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <ContextPicker options={options} value={ctx} onChange={setCtx} />
          <Button onClick={saveAssignment} disabled={busy || !facultyId || !ctx.subjectId || !ctx.sectionId}>
            {busy ? <Loader2 className="animate-spin" /> : <Plus />} Assign
          </Button>
        </div>
        {assignments.length === 0 ? (
          <div className="p-4"><EmptyState icon={Plus} title="No assignments yet" description="Assign faculty so they can mark attendance for their subjects." /></div>
        ) : (
          <Table>
            <TableHeader><TableRow><TableHead>Faculty</TableHead><TableHead>Subject</TableHead><TableHead>Section</TableHead><TableHead>Year</TableHead><TableHead className="w-16" /></TableRow></TableHeader>
            <TableBody>
              {assignments.map((a) => (
                <TableRow key={a.id}>
                  <TableCell>{a.facultyName}</TableCell>
                  <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{a.subjectCode}</span> {a.subjectName}</TableCell>
                  <TableCell>Section {a.sectionName} · {a.programName} {a.admissionYear}</TableCell>
                  <TableCell>{a.academicYear}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${a.facultyName} from ${a.subjectCode}`} onClick={() => setRemoving({ kind: "assignment", id: a.id, label: `${a.facultyName} · ${a.subjectCode} · ${a.sectionName}` })}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <ConfirmDialog
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
        title={removing?.kind === "threshold" ? "Remove this threshold?" : "Remove this assignment?"}
        description={
          removing?.kind === "threshold"
            ? `${removing.label}. Students it covered fall back to a broader threshold, or become not yet evaluated if none applies. Sessions and past dates are not changed.`
            : `${removing?.label}. Attendance already recorded stays; the faculty member can no longer mark new sessions for it.`
        }
        confirmLabel="Remove"
        destructive
        pending={busy}
        onConfirm={remove}
      />
    </div>
  );
}
