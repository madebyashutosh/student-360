"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { GradingSchemeView, SubjectView } from "@/modules/academics/shared";

interface Props {
  subjects: SubjectView[];
  schemes: GradingSchemeView[];
  departments: { id: string; name: string }[];
  can: { subjects: boolean; allocate: boolean; configure: boolean };
}

const errorOf = (err: unknown, fallback: string) => (err instanceof ApiClientError ? err.message : fallback);

function useSave(onDone: () => void) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true);
    setError(null);
    try {
      await action();
      toast.success(success);
      onDone();
      router.refresh();
    } catch (err) {
      setError(errorOf(err, "Could not save"));
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, run, setError };
}

function SubjectDialog({ subject, open, onClose, departments }: { subject: SubjectView | null; open: boolean; onClose: () => void; departments: Props["departments"] }) {
  const [form, setForm] = useState({ departmentId: "", code: "", name: "", credits: "4", semester: "1", isActive: true });
  const [seed, setSeed] = useState<string | null>(null);
  const { busy, error, run, setError } = useSave(onClose);
  const key = open ? (subject?.id ?? "new") : null;
  if (key !== seed) {
    setSeed(key);
    if (open) {
      setForm(subject ? { departmentId: subject.departmentId, code: subject.code, name: subject.name, credits: String(subject.credits), semester: String(subject.semester), isActive: subject.isActive } : { departmentId: "", code: "", name: "", credits: "4", semester: "1", isActive: true });
      setError(null);
    }
  }
  const body = { ...form, credits: Number(form.credits), semester: Number(form.semester) };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{subject ? "Edit subject" : "New subject"}</DialogTitle>
          <DialogDescription>Credits and semester are locked once results exist for the subject.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Department</Label>
            <Select value={form.departmentId} onValueChange={(v) => setForm({ ...form, departmentId: v })} disabled={!!subject}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
              <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="sub-code">Subject code</Label><Input id="sub-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="sub-name">Subject name</Label><Input id="sub-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="sub-credits">Credits</Label><Input id="sub-credits" inputMode="decimal" value={form.credits} onChange={(e) => setForm({ ...form, credits: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="sub-sem">Semester</Label><Input id="sub-sem" inputMode="numeric" value={form.semester} onChange={(e) => setForm({ ...form, semester: e.target.value })} /></div>
          <div className="flex items-center gap-2 sm:col-span-2"><Checkbox id="sub-active" checked={form.isActive} onCheckedChange={(v) => setForm({ ...form, isActive: v === true })} /><Label htmlFor="sub-active" className="font-normal">Active (can be used in examinations)</Label></div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button disabled={busy} onClick={() => run(() => (subject ? apiRequest(`/api/v1/academics/subjects/${subject.id}`, "PATCH", { ...body, departmentId: undefined }) : apiRequest("/api/v1/academics/subjects", "POST", body)), subject ? "Subject updated" : "Subject created")}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CohortAllocationDialog({ open, onClose, subjects, departments }: { open: boolean; onClose: () => void; subjects: SubjectView[]; departments: Props["departments"] }) {
  const [form, setForm] = useState({ departmentId: "", batch: "", division: "", semester: "1", academicYear: "" });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const { busy, error, run } = useSave(onClose);
  const available = subjects.filter((s) => s.isActive && s.departmentId === form.departmentId && s.semester === Number(form.semester));
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Allocate subjects to a batch</DialogTitle>
          <DialogDescription>Allocates the chosen subjects to every student of the batch (and division). Students who already have a subject for the semester are skipped.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label>Department</Label>
            <Select value={form.departmentId} onValueChange={(v) => { setForm({ ...form, departmentId: v }); setPicked(new Set()); }}>
              <SelectTrigger className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
              <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="al-batch">Batch</Label><Input id="al-batch" placeholder="2024-28" value={form.batch} onChange={(e) => setForm({ ...form, batch: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="al-div">Division (optional)</Label><Input id="al-div" value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="al-sem">Semester</Label><Input id="al-sem" inputMode="numeric" value={form.semester} onChange={(e) => { setForm({ ...form, semester: e.target.value }); setPicked(new Set()); }} /></div>
          <div className="space-y-1.5"><Label htmlFor="al-year">Academic year</Label><Input id="al-year" placeholder="2025-26" value={form.academicYear} onChange={(e) => setForm({ ...form, academicYear: e.target.value })} /></div>
        </div>
        <fieldset className="space-y-1.5">
          <legend className="text-sm font-medium">Subjects of semester {form.semester}</legend>
          {available.length === 0 ? <p className="text-sm text-muted-foreground">Select a department and semester with defined subjects.</p> : available.map((s) => (
            <div key={s.id} className="flex items-center gap-2">
              <Checkbox id={`al-${s.id}`} checked={picked.has(s.id)} onCheckedChange={(v) => setPicked((p) => { const n = new Set(p); if (v === true) n.add(s.id); else n.delete(s.id); return n; })} />
              <Label htmlFor={`al-${s.id}`} className="font-normal"><span className="font-mono text-xs">{s.code}</span> {s.name} · {s.credits} cr</Label>
            </div>
          ))}
        </fieldset>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button disabled={busy || picked.size === 0} onClick={() => run(() => apiRequest("/api/v1/academics/allocations", "POST", { subjectIds: [...picked], semester: Number(form.semester), academicYear: form.academicYear.trim(), departmentId: form.departmentId, batch: form.batch.trim(), division: form.division.trim() || undefined }), "Subjects allocated")}>{busy ? "Allocating…" : "Allocate"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface BandForm { grade: string; minPercent: string; gradePoints: string; isPass: boolean }

function SchemeDialog({ scheme, open, onClose }: { scheme: GradingSchemeView | null; open: boolean; onClose: () => void }) {
  const blank = { code: "", name: "", maxGradePoint: "10", cgpaAttemptPolicy: "LATEST" as "LATEST" | "BEST", cgpaIncludesFailed: false, goodStandingMinCgpa: "5", isDefault: false };
  const [form, setForm] = useState(blank);
  const [bands, setBands] = useState<BandForm[]>([]);
  const [seed, setSeed] = useState<string | null>(null);
  const { busy, error, run, setError } = useSave(onClose);
  const key = open ? (scheme?.id ?? "new") : null;
  if (key !== seed) {
    setSeed(key);
    if (open) {
      setError(null);
      if (scheme) {
        setForm({ code: scheme.code, name: scheme.name, maxGradePoint: String(scheme.maxGradePoint), cgpaAttemptPolicy: scheme.cgpaAttemptPolicy, cgpaIncludesFailed: scheme.cgpaIncludesFailed, goodStandingMinCgpa: String(scheme.goodStandingMinCgpa), isDefault: scheme.isDefault });
        setBands(scheme.bands.map((b) => ({ grade: b.grade, minPercent: String(b.minPercent), gradePoints: String(b.gradePoints), isPass: b.isPass })));
      } else {
        setForm(blank);
        setBands([{ grade: "F", minPercent: "0", gradePoints: "0", isPass: false }]);
      }
    }
  }
  const setBand = (i: number, patch: Partial<BandForm>) => setBands((b) => b.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const payload = {
    ...form,
    maxGradePoint: Number(form.maxGradePoint),
    goodStandingMinCgpa: Number(form.goodStandingMinCgpa),
    bands: bands.map((b) => ({ grade: b.grade, minPercent: Number(b.minPercent), gradePoints: Number(b.gradePoints), isPass: b.isPass })),
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{scheme ? "Edit grading scheme" : "New grading scheme"}</DialogTitle>
          <DialogDescription>Bands map a percentage to a grade and grade points. Bands cannot be changed once the scheme has graded results.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5"><Label htmlFor="gs-code">Code</Label><Input id="gs-code" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label htmlFor="gs-name">Name</Label><Input id="gs-name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
          <div className="space-y-1.5"><Label htmlFor="gs-max">Maximum grade point</Label><Input id="gs-max" inputMode="decimal" value={form.maxGradePoint} onChange={(e) => setForm({ ...form, maxGradePoint: e.target.value })} /></div>
          <div className="space-y-1.5">
            <Label>CGPA counts</Label>
            <Select value={form.cgpaAttemptPolicy} onValueChange={(v) => setForm({ ...form, cgpaAttemptPolicy: v === "BEST" ? "BEST" : "LATEST" })}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="LATEST">Latest attempt</SelectItem><SelectItem value="BEST">Best attempt</SelectItem></SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5"><Label htmlFor="gs-good">Good standing CGPA</Label><Input id="gs-good" inputMode="decimal" value={form.goodStandingMinCgpa} onChange={(e) => setForm({ ...form, goodStandingMinCgpa: e.target.value })} /></div>
          <div className="flex items-center gap-2 sm:col-span-3"><Checkbox id="gs-failed" checked={form.cgpaIncludesFailed} onCheckedChange={(v) => setForm({ ...form, cgpaIncludesFailed: v === true })} /><Label htmlFor="gs-failed" className="font-normal">Include failed subjects in CGPA</Label></div>
          <div className="flex items-center gap-2 sm:col-span-3"><Checkbox id="gs-default" checked={form.isDefault} onCheckedChange={(v) => setForm({ ...form, isDefault: v === true })} /><Label htmlFor="gs-default" className="font-normal">Institution default (used for CGPA policy)</Label></div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Grade bands</h3><Button size="sm" variant="outline" onClick={() => setBands((b) => [...b, { grade: "", minPercent: "", gradePoints: "", isPass: true }])}><Plus /> Add band</Button></div>
          <div className="max-h-56 space-y-1.5 overflow-auto">
            {bands.map((b, i) => (
              <div key={i} className="grid grid-cols-[1fr_1fr_1fr_auto_auto] items-center gap-2">
                <Input aria-label="Grade" placeholder="Grade" value={b.grade} onChange={(e) => setBand(i, { grade: e.target.value })} />
                <Input aria-label="Minimum percent" placeholder="Min %" inputMode="decimal" value={b.minPercent} onChange={(e) => setBand(i, { minPercent: e.target.value })} />
                <Input aria-label="Grade points" placeholder="Points" inputMode="decimal" value={b.gradePoints} onChange={(e) => setBand(i, { gradePoints: e.target.value })} />
                <span className="flex items-center gap-1.5 text-xs"><Checkbox aria-label="Pass" checked={b.isPass} onCheckedChange={(v) => setBand(i, { isPass: v === true })} /> Pass</span>
                <Button variant="ghost" size="icon" aria-label="Remove band" onClick={() => setBands((x) => x.filter((_, j) => j !== i))}><Trash2 /></Button>
              </div>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button disabled={busy} onClick={() => run(() => (scheme ? apiRequest(`/api/v1/academics/grading-schemes/${scheme.id}`, "PUT", payload) : apiRequest("/api/v1/academics/grading-schemes", "POST", payload)), "Grading scheme saved")}>{busy ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function StructureManager({ subjects, schemes, departments, can }: Props) {
  const [subjectDialog, setSubjectDialog] = useState<{ open: boolean; subject: SubjectView | null }>({ open: false, subject: null });
  const [schemeDialog, setSchemeDialog] = useState<{ open: boolean; scheme: GradingSchemeView | null }>({ open: false, scheme: null });
  const [allocating, setAllocating] = useState(false);

  return (
    <Tabs defaultValue="subjects">
      <TabsList>
        <TabsTrigger value="subjects">Subjects</TabsTrigger>
        <TabsTrigger value="grading">Grading schemes</TabsTrigger>
      </TabsList>

      <TabsContent value="subjects" className="space-y-3">
        <div className="flex flex-wrap justify-end gap-2">
          {can.allocate && <Button variant="outline" onClick={() => setAllocating(true)}>Allocate to batch</Button>}
          {can.subjects && <Button onClick={() => setSubjectDialog({ open: true, subject: null })}><Plus /> New subject</Button>}
        </div>
        {subjects.length === 0 ? (
          <EmptyState icon={Plus} title="No subjects" description="Define subjects per department and semester, then allocate them to students." />
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <Table>
              <TableHeader><TableRow><TableHead>Code</TableHead><TableHead>Name</TableHead><TableHead>Department</TableHead><TableHead className="text-right">Credits</TableHead><TableHead className="text-right">Sem</TableHead><TableHead className="text-right">Allocated</TableHead><TableHead>Status</TableHead>{can.subjects && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}</TableRow></TableHeader>
              <TableBody>
                {subjects.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs">{s.code}</TableCell>
                    <TableCell className="max-w-56 truncate">{s.name}</TableCell>
                    <TableCell>{s.departmentName}</TableCell>
                    <TableCell className="text-right">{s.credits}</TableCell>
                    <TableCell className="text-right">{s.semester}</TableCell>
                    <TableCell className="text-right">{s.allocations}</TableCell>
                    <TableCell><StatusBadge status={s.isActive ? "success" : "neutral"}>{s.isActive ? "Active" : "Inactive"}</StatusBadge></TableCell>
                    {can.subjects && <TableCell><Button variant="ghost" size="icon" aria-label={`Edit ${s.code}`} onClick={() => setSubjectDialog({ open: true, subject: s })}><Pencil /></Button></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </TabsContent>

      <TabsContent value="grading" className="space-y-3">
        {can.configure && <div className="flex justify-end"><Button onClick={() => setSchemeDialog({ open: true, scheme: null })}><Plus /> New scheme</Button></div>}
        {schemes.length === 0 ? (
          <EmptyState icon={Plus} title="No grading scheme" description="Marks cannot be graded until an administrator defines a grading scheme." />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {schemes.map((s) => (
              <section key={s.id} className="rounded-lg border bg-card">
                <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold">{s.name} {s.isDefault && <StatusBadge status="info">Default</StatusBadge>}</h3>
                  {can.configure && <Button variant="ghost" size="icon" aria-label={`Edit ${s.name}`} onClick={() => setSchemeDialog({ open: true, scheme: s })}><Pencil /></Button>}
                </div>
                <p className="px-4 pt-3 text-xs text-muted-foreground">Out of {s.maxGradePoint}. CGPA uses the {s.cgpaAttemptPolicy === "BEST" ? "best" : "latest"} attempt{s.cgpaIncludesFailed ? ", including failed subjects" : ""}. Good standing at CGPA ≥ {s.goodStandingMinCgpa}.</p>
                <Table>
                  <TableHeader><TableRow><TableHead>Grade</TableHead><TableHead className="text-right">From %</TableHead><TableHead className="text-right">Points</TableHead><TableHead>Result</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {[...s.bands].sort((a, b) => b.minPercent - a.minPercent).map((b) => (
                      <TableRow key={b.grade}><TableCell>{b.grade}</TableCell><TableCell className="text-right">{b.minPercent}</TableCell><TableCell className="text-right">{b.gradePoints}</TableCell><TableCell>{b.isPass ? "Pass" : "Fail"}</TableCell></TableRow>
                    ))}
                  </TableBody>
                </Table>
              </section>
            ))}
          </div>
        )}
      </TabsContent>

      <SubjectDialog open={subjectDialog.open} subject={subjectDialog.subject} onClose={() => setSubjectDialog({ open: false, subject: null })} departments={departments} />
      <CohortAllocationDialog open={allocating} onClose={() => setAllocating(false)} subjects={subjects} departments={departments} />
      <SchemeDialog open={schemeDialog.open} scheme={schemeDialog.scheme} onClose={() => setSchemeDialog({ open: false, scheme: null })} />
    </Tabs>
  );
}
