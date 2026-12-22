"use client";

import { HelpHint } from "@/components/shared/help-hint";
import { ChevronDown, Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import { cn, formatDate } from "@/lib/utils";
import {
  STANDING_LABELS,
  type ResultView,
  type SemesterBlock,
  type StudentAcademicRecord,
  type SubjectView,
} from "@/modules/academics/shared";
import { BarChart, ProgressionCharts } from "./trend-charts";

const fmt = (n: number | null, digits = 2) => (n === null ? "—" : n.toFixed(digits));

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border bg-card p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 truncate text-lg font-semibold">{value}</dd>
      {hint && <p className="truncate text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function OutcomeBadge({ outcome }: { outcome: "PASS" | "FAIL" }) {
  return <StatusBadge status={outcome === "PASS" ? "success" : "error"}>{outcome === "PASS" ? "Pass" : "Fail"}</StatusBadge>;
}

function ResultsTable({ results, onEdit }: { results: ResultView[]; onEdit?: (r: ResultView) => void }) {
  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Code</TableHead>
            <TableHead>Subject</TableHead>
            <TableHead className="text-right">Credits</TableHead>
            <TableHead className="text-right">Max</TableHead>
            <TableHead className="text-right">Marks</TableHead>
            <TableHead>Grade</TableHead>
            <TableHead className="text-right">Grade pts</TableHead>
            <TableHead>Result</TableHead>
            <TableHead>Attempt</TableHead>
            {onEdit && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {results.map((r) => (
            <TableRow key={r.id}>
              <TableCell className="font-mono text-xs">{r.subjectCode}</TableCell>
              <TableCell className="max-w-56 truncate">{r.subjectName}</TableCell>
              <TableCell className="text-right">{r.credits}</TableCell>
              <TableCell className="text-right">{r.maxMarks}</TableCell>
              <TableCell className="text-right">{r.marksObtained}</TableCell>
              <TableCell>{r.grade}</TableCell>
              <TableCell className="text-right">{r.gradePoints}</TableCell>
              <TableCell><OutcomeBadge outcome={r.outcome} /></TableCell>
              <TableCell>{r.attemptNumber}{r.attemptNumber > 1 ? " (re-attempt)" : ""}</TableCell>
              {onEdit && (
                <TableCell>
                  <Button variant="ghost" size="icon" aria-label={`Edit ${r.subjectCode}`} onClick={() => onEdit(r)}>
                    <Pencil />
                  </Button>
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export function SemesterCards({ blocks, onEdit, draft }: { blocks: SemesterBlock[]; onEdit?: (r: ResultView) => void; draft?: boolean }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(blocks.slice(-1).map((b) => b.semester)));
  if (blocks.length === 0) {
    return <EmptyState icon={ChevronDown} title={draft ? "No draft results" : "No published results yet"} description={draft ? "Uploaded marks appear here until they are published." : "Results appear here once the examination office publishes them."} />;
  }
  return (
    <div className="space-y-2">
      {blocks.map((b) => (
        <Collapsible
          key={b.semester}
          open={open.has(b.semester)}
          onOpenChange={(v) => setOpen((prev) => { const next = new Set(prev); if (v) next.add(b.semester); else next.delete(b.semester); return next; })}
          className="rounded-lg border bg-card"
        >
          <CollapsibleTrigger className="flex w-full flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring">
            <span className="text-sm font-semibold">Semester {b.semester}</span>
            <span className="text-xs text-muted-foreground">{b.academicYear ?? "—"}</span>
            <span className="text-xs">SGPA <strong>{fmt(b.sgpa)}</strong></span>
            <span className="text-xs">Credits {b.creditsEarned}/{b.credits}</span>
            <span className="text-xs">Backlogs <strong>{b.backlogs}</strong></span>
            {draft && <StatusBadge status="pending">Draft</StatusBadge>}
            <ChevronDown aria-hidden className={cn("ml-auto size-4 text-muted-foreground transition-transform", open.has(b.semester) && "rotate-180")} />
          </CollapsibleTrigger>
          <CollapsibleContent className="border-t">
            <ResultsTable results={b.results} onEdit={onEdit} />
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}

export function EditResultDialog({ result, onClose }: { result: ResultView | null; onClose: () => void }) {
  const router = useRouter();
  const [marks, setMarks] = useState("");
  const [grade, setGrade] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [lastId, setLastId] = useState<string | null>(null);
  if (result && result.id !== lastId) {
    setLastId(result.id);
    setMarks(String(result.marksObtained));
    setGrade("");
    setError(null);
  }
  async function save() {
    if (!result) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/v1/academics/results/${result.id}`, "PATCH", { marksObtained: marks, ...(grade.trim() ? { grade: grade.trim() } : {}) });
      toast.success("Draft result updated");
      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Could not save the result");
    } finally {
      setSaving(false);
    }
  }
  return (
    <Dialog open={!!result} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit draft result</DialogTitle>
          <DialogDescription>{result?.subjectCode} · {result?.subjectName}. Published results cannot be edited; the grade is recomputed from the marks unless you supply one. <HelpHint to="academicsDraftEdit" /></DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-marks">Marks obtained (max {result?.maxMarks})</Label>
            <Input id="edit-marks" inputMode="decimal" value={marks} onChange={(e) => setMarks(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-grade">Grade (optional)</Label>
            <Input id="edit-grade" value={grade} onChange={(e) => setGrade(e.target.value)} placeholder="Derived from marks" />
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function AllocationPanel({ record, subjects }: { record: StudentAcademicRecord; subjects: SubjectView[] }) {
  const router = useRouter();
  const [subjectId, setSubjectId] = useState("");
  const [semester, setSemester] = useState(String(record.overview.student.currentSemester ?? 1));
  const [year, setYear] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bySemester = new Map<number, typeof record.allocations>();
  for (const a of record.allocations) bySemester.set(a.semester, [...(bySemester.get(a.semester) ?? []), a]);

  async function add() {
    setBusy(true);
    setError(null);
    try {
      const result = await apiRequest<{ created: number; skipped: number }>("/api/v1/academics/allocations", "POST", {
        subjectIds: [subjectId],
        semester: Number(semester),
        academicYear: year.trim(),
        studentIds: [record.overview.student.id],
      });
      if (result.created === 0) toast.info("This subject is already allocated for the semester");
      else toast.success("Subject allocated");
      setSubjectId("");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.fieldErrors["academicYear"] ?? err.message : "Could not allocate the subject");
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    try {
      await apiRequest(`/api/v1/academics/allocations/${id}`, "DELETE");
      toast.success("Allocation removed");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiClientError ? err.message : "Could not remove the allocation");
    }
  }

  return (
    <div className="space-y-4">
      {record.canManage && (
        <div className="grid items-end gap-3 rounded-lg border bg-card p-3 sm:grid-cols-[1fr_6rem_8rem_auto]">
          <div className="space-y-1.5">
            <Label>Subject</Label>
            <Select value={subjectId} onValueChange={setSubjectId}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select a subject" /></SelectTrigger>
              <SelectContent>
                {subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="alloc-sem">Semester</Label>
            <Input id="alloc-sem" inputMode="numeric" value={semester} onChange={(e) => setSemester(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="alloc-year">Academic year</Label>
            <Input id="alloc-year" placeholder="2025-26" value={year} onChange={(e) => setYear(e.target.value)} />
          </div>
          <Button onClick={add} disabled={busy || !subjectId || !year.trim()}><Plus /> Allocate</Button>
          {error && <p role="alert" className="text-sm text-destructive sm:col-span-4">{error}</p>}
        </div>
      )}
      {bySemester.size === 0 ? (
        <EmptyState icon={Plus} title="No subjects allocated" description="Subjects are allocated per semester. Duplicate allocations are rejected." />
      ) : (
        [...bySemester.entries()].sort(([a], [b]) => a - b).map(([sem, rows]) => (
          <div key={sem} className="rounded-lg border bg-card">
            <h3 className="border-b px-4 py-2 text-sm font-semibold">Semester {sem}</h3>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead><TableHead>Subject</TableHead><TableHead className="text-right">Credits</TableHead><TableHead>Year</TableHead>
                  {record.canManage && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell className="font-mono text-xs">{a.subjectCode}</TableCell>
                    <TableCell>{a.subjectName}</TableCell>
                    <TableCell className="text-right">{a.credits}</TableCell>
                    <TableCell>{a.academicYear}</TableCell>
                    {record.canManage && (
                      <TableCell>
                        <Button variant="ghost" size="icon" aria-label={`Remove ${a.subjectCode}`} onClick={() => remove(a.id)}><Trash2 /></Button>
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ))
      )}
    </div>
  );
}

export function StudentAcademicView({ record, subjects = [] }: { record: StudentAcademicRecord; subjects?: SubjectView[] }) {
  const { overview } = record;
  const s = overview.student;
  const [editing, setEditing] = useState<ResultView | null>(null);
  const latestSem = record.semesters[record.semesters.length - 1];
  const [subjectSem, setSubjectSem] = useState<string>(latestSem ? String(latestSem.semester) : "");
  const subjectBlock = record.semesters.find((b) => String(b.semester) === subjectSem);
  const standingStatus = overview.standing === "GOOD" ? "success" : overview.standing === "NO_RESULTS" ? "neutral" : "warning";

  return (
    <Tabs defaultValue="overview" className="min-w-0">
      <TabsList>
        <TabsTrigger value="overview">Overview</TabsTrigger>
        <TabsTrigger value="results">Semester Results</TabsTrigger>
        <TabsTrigger value="trends">SGPA / CGPA Trends</TabsTrigger>
        <TabsTrigger value="backlogs">Backlogs{overview.activeBacklogs > 0 ? ` (${overview.activeBacklogs})` : ""}</TabsTrigger>
        <TabsTrigger value="allocation">Subject Allocation</TabsTrigger>
        <TabsTrigger value="history">Academic History</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-4">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Student" value={s.name} hint={s.institutionalId ?? undefined} />
          <Stat label="School / department" value={s.department ?? "—"} hint={s.school ?? undefined} />
          <Stat label="Program / section" value={s.program ?? "—"} hint={s.section ? `Section ${s.section}${s.admissionYear ? ` · ${s.admissionYear}` : ""}` : undefined} />
          <Stat label="Current semester" value={s.currentSemester ?? "—"} />
          <Stat label="Semesters completed" value={overview.semestersCompleted} />
          <Stat label="Overall CGPA" value={fmt(overview.cgpa)} hint={`out of ${overview.maxGradePoint}`} />
          <Stat label="Latest SGPA" value={fmt(overview.latestSgpa)} />
          <Stat label="Active backlogs" value={overview.activeBacklogs} />
        </dl>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Academic standing</span>
          <StatusBadge status={standingStatus}>{STANDING_LABELS[overview.standing]}</StatusBadge>
          <HelpHint to="academicsCalculations" label="How these are calculated" />
          <span className="text-xs text-muted-foreground">Based on published results only. CGPA is credit-weighted using the institution&apos;s grading policy ({overview.policy.attemptPolicy === "BEST" ? "best attempt" : "latest attempt"} counts).</span>
        </div>
      </TabsContent>

      <TabsContent value="results" className="space-y-4">
        <SemesterCards blocks={record.semesters} />
        {record.canManage && record.drafts.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">Unpublished (draft) results — visible to staff only</h3>
            <SemesterCards blocks={record.drafts} onEdit={setEditing} draft />
          </div>
        )}
      </TabsContent>

      <TabsContent value="trends" className="space-y-4">
        {record.progression.length === 0 ? (
          <EmptyState icon={ChevronDown} title="No trends yet" description="Trends are drawn from published results only." />
        ) : (
          <>
            <ProgressionCharts points={record.progression} maxGradePoint={overview.maxGradePoint} />
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-1">
                <h3 className="text-sm font-semibold">Semester comparison (SGPA)</h3>
                <BarChart title="SGPA by semester" max={overview.maxGradePoint} items={record.semesters.map((b) => ({ label: `S${b.semester}`, value: b.sgpa === null ? null : Number(b.sgpa.toFixed(2)) }))} />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">Subject-wise performance (%)</h3>
                  <Select value={subjectSem} onValueChange={setSubjectSem}>
                    <SelectTrigger className="h-8 w-32"><SelectValue placeholder="Semester" /></SelectTrigger>
                    <SelectContent>
                      {record.semesters.map((b) => <SelectItem key={b.semester} value={String(b.semester)}>Semester {b.semester}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <BarChart title="Subject-wise percentage" max={100} color="text-success" items={(subjectBlock?.results ?? []).map((r) => ({ label: r.subjectCode, value: Math.round(r.percent) }))} />
              </div>
            </div>
          </>
        )}
      </TabsContent>

      <TabsContent value="backlogs">
        {record.backlogs.length === 0 ? (
          <EmptyState icon={ChevronDown} title="No backlogs" description="Failed subjects and their attempt history appear here." />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead><TableHead>Original sem</TableHead><TableHead>Attempts</TableHead><TableHead>Latest result</TableHead><TableHead>Status</TableHead><TableHead>Cleared in</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {record.backlogs.map((b) => (
                  <TableRow key={b.subjectId}>
                    <TableCell><span className="font-mono text-xs">{b.subjectCode}</span> {b.subjectName}</TableCell>
                    <TableCell>{b.originalSemester}</TableCell>
                    <TableCell>
                      <ol className="text-xs">
                        {b.attempts.map((a) => (
                          <li key={a.attemptNumber}>#{a.attemptNumber} · {a.examinationName} · {a.marksObtained}/{a.maxMarks} · {a.outcome === "PASS" ? "Pass" : "Fail"}</li>
                        ))}
                      </ol>
                    </TableCell>
                    <TableCell><OutcomeBadge outcome={b.latest.outcome} /> <span className="text-xs text-muted-foreground">attempt {b.latest.attemptNumber}</span></TableCell>
                    <TableCell><StatusBadge status={b.status === "ACTIVE" ? "error" : "success"}>{b.status === "ACTIVE" ? "Active" : "Cleared"}</StatusBadge></TableCell>
                    <TableCell>{b.cleared ? `Sem ${b.cleared.semester} (${b.cleared.academicYear})` : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      <TabsContent value="allocation">
        <AllocationPanel record={record} subjects={subjects} />
      </TabsContent>

      <TabsContent value="history">
        <div className="overflow-x-auto rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Department</TableHead><TableHead>Program</TableHead><TableHead>Admission year</TableHead><TableHead>Section</TableHead><TableHead>Semester</TableHead><TableHead>From</TableHead><TableHead>To</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {record.mappings.map((m) => (
                <TableRow key={m.id}>
                  <TableCell>{m.department ?? "—"}</TableCell>
                  <TableCell>{m.program ?? "—"}</TableCell>
                  <TableCell>{m.admissionYear ?? "—"}</TableCell>
                  <TableCell>{m.section ?? "—"}</TableCell>
                  <TableCell>{m.semester ?? "—"}</TableCell>
                  <TableCell>{formatDate(m.from)}</TableCell>
                  <TableCell>{m.to ? formatDate(m.to) : <StatusBadge status="info">Current</StatusBadge>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Every move between program, section or semester is kept as a new row; earlier mappings are never overwritten.</p>
      </TabsContent>

      <EditResultDialog result={editing} onClose={() => setEditing(null)} />
    </Tabs>
  );
}
