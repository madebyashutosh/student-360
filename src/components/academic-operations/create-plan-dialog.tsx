"use client";

import { Loader2, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { FormMessage } from "@/components/shared/form-message";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ApiClientError, apiRequest } from "@/lib/api/client";
import type { FilterOptions, PlanDetail } from "@/modules/academic-operations/shared";
import { apiMessage } from "./ops-ui";
import { useEligibleFaculty } from "./use-eligible-faculty";

const NONE = "__none__";

export function CreatePlanDialog({ options }: { options: FilterOptions }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({ deptId: "", semester: "", batchId: "", divisionId: "", subjectId: "", academicYear: options.academicYears[0] ?? "", facultyId: "", theoryRoomId: NONE, practicalRoomId: NONE });
  const set = (patch: Partial<typeof form>) =>
    setForm((f) => ({ ...f, ...patch, ...(("subjectId" in patch || "divisionId" in patch || "academicYear" in patch) && !("facultyId" in patch) ? { facultyId: "" } : {}) }));
  const { faculty: eligibleFaculty } = useEligibleFaculty({ subjectId: form.subjectId, divisionId: form.divisionId, academicYear: form.academicYear.trim() });

  const batches = options.batches.filter((b) => !form.deptId || b.departmentId === form.deptId);
  const divisions = options.divisions.filter((d) => d.batchId === form.batchId);
  const subjects = options.subjects.filter((s) => (!form.deptId || s.departmentId === form.deptId) && (!form.semester || s.semester === Number(form.semester)));
  const classrooms = options.rooms.filter((r) => r.isActive && r.kind === "CLASSROOM");
  const labs = options.rooms.filter((r) => r.isActive && r.kind === "LAB");

  async function create() {
    setBusy(true);
    setErrors({});
    try {
      const plan = await apiRequest<PlanDetail>("/api/v1/academic-operations/plans", "POST", {
        subjectId: form.subjectId,
        batchId: form.batchId,
        divisionId: form.divisionId,
        academicYear: form.academicYear,
        semester: Number(form.semester),
        facultyId: form.facultyId,
        theoryRoomId: form.theoryRoomId === NONE ? null : form.theoryRoomId,
        practicalRoomId: form.practicalRoomId === NONE ? null : form.practicalRoomId,
      });
      toast.success("Lecture plan created. Add the planned sessions next.");
      setOpen(false);
      router.push(`/academic-operations/plans/${plan.id}`);
    } catch (err) {
      if (err instanceof ApiClientError && Object.keys(err.fieldErrors).length) setErrors(err.fieldErrors);
      toast.error(apiMessage(err, "The plan could not be created"));
    } finally {
      setBusy(false);
    }
  }

  const select = (id: string, label: string, value: string, onChange: (v: string) => void, items: { value: string; label: string }[], error?: string, placeholder?: string) => (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full" aria-invalid={!!error}><SelectValue placeholder={placeholder ?? `Select ${label.toLowerCase()}`} /></SelectTrigger>
        <SelectContent>{items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}</SelectContent>
      </Select>
      <FormMessage>{error}</FormMessage>
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus /> Create plan</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Create lecture plan</DialogTitle>
          <DialogDescription>One plan per subject and division. The faculty must already teach the subject to that division.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          {select("cp-dept", "Department", form.deptId, (v) => set({ deptId: v, batchId: "", divisionId: "", subjectId: "" }), options.departments.map((d) => ({ value: d.id, label: d.name })))}
          {select("cp-sem", "Semester", form.semester, (v) => set({ semester: v, subjectId: "" }), options.semesters.map((n) => ({ value: String(n), label: `Semester ${n}` })), errors.semester)}
          {select("cp-batch", "Batch", form.batchId, (v) => set({ batchId: v, divisionId: "" }), batches.map((b) => ({ value: b.id, label: b.name })), errors.batchId)}
          {select("cp-div", "Division", form.divisionId, (v) => set({ divisionId: v }), divisions.map((d) => ({ value: d.id, label: d.name })), errors.divisionId)}
          <div className="sm:col-span-2">
            {select("cp-subject", "Subject", form.subjectId, (v) => set({ subjectId: v }), subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })), errors.subjectId)}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cp-year">Academic year</Label>
            <Input id="cp-year" placeholder="2025-26" value={form.academicYear} onChange={(e) => set({ academicYear: e.target.value })} aria-invalid={!!errors.academicYear} />
            <FormMessage>{errors.academicYear}</FormMessage>
          </div>
          {select("cp-faculty", "Faculty", form.facultyId, (v) => set({ facultyId: v }), eligibleFaculty.map((f) => ({ value: f.id, label: f.name })), errors.facultyId, form.subjectId && form.divisionId ? (eligibleFaculty.length ? "Select faculty" : "No faculty assigned") : "Select subject and division first")}
          {select("cp-troom", "Theory room", form.theoryRoomId, (v) => set({ theoryRoomId: v }), [{ value: NONE, label: "No fixed room" }, ...classrooms.map((r) => ({ value: r.id, label: `${r.code} · ${r.name}` }))])}
          {select("cp-proom", "Practical lab", form.practicalRoomId, (v) => set({ practicalRoomId: v }), [{ value: NONE, label: "No fixed lab" }, ...labs.map((r) => ({ value: r.id, label: `${r.code} · ${r.name}` }))])}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={create} disabled={busy || !form.subjectId || !form.divisionId || !form.facultyId || !form.semester}>
            {busy && <Loader2 className="animate-spin" />} Create plan
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
