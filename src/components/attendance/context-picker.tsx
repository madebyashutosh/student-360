"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AttendanceOptions } from "@/modules/attendance/shared";

export interface PickedContext {
  academicYear: string;
  batchId: string;
  divisionId: string;
  semester: string;
  subjectId: string;
}

export const emptyContext = (options: AttendanceOptions): PickedContext => ({
  academicYear: options.academicYears[0] ?? "",
  batchId: "",
  divisionId: "",
  semester: "",
  subjectId: "",
});

/**
 * Academic year, batch, division, semester and (optionally) subject. Each choice narrows the next;
 * faculty without unrestricted access only see the subjects and divisions assigned to them.
 */
export function ContextPicker({
  options,
  value,
  onChange,
  withSubject = true,
}: {
  options: AttendanceOptions;
  value: PickedContext;
  onChange: (next: PickedContext) => void;
  withSubject?: boolean;
}) {
  const { structure } = options;
  const assigned = options.unrestricted ? null : options.assignments.filter((a) => a.academicYear === value.academicYear);
  const batch = structure.batches.find((b) => b.id === value.batchId);
  const batches = structure.batches.filter((b) => !assigned || assigned.some((a) => a.batchId === b.id));
  const divisions = structure.divisions.filter((d) => d.batchId === value.batchId && (!assigned || assigned.some((a) => a.divisionId === d.id)));
  const semesters = structure.semesters.filter((s) => batch && s.departmentId === batch.departmentId);
  const subjects = options.subjects.filter(
    (s) =>
      batch &&
      s.offerings.some(
        (o) =>
          o.departmentId === batch.departmentId &&
          String(o.semester) === value.semester &&
          (!o.batchId || o.batchId === value.batchId) &&
          (!o.divisionId || o.divisionId === value.divisionId) &&
          (!o.academicYear || o.academicYear === value.academicYear),
      ) &&
      (!assigned || !value.divisionId || assigned.some((a) => a.subjectId === s.id && a.divisionId === value.divisionId)),
  );

  const set = (patch: Partial<PickedContext>) => onChange({ ...value, ...patch });
  const field = "space-y-1.5";

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className={field}>
        <Label htmlFor="ctx-year">Academic year</Label>
        <Select value={value.academicYear} onValueChange={(v) => set({ academicYear: v, batchId: "", divisionId: "", semester: "", subjectId: "" })}>
          <SelectTrigger id="ctx-year" className="w-full"><SelectValue placeholder="Select year" /></SelectTrigger>
          <SelectContent>{options.academicYears.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-batch">Batch</Label>
        <Select value={value.batchId} onValueChange={(v) => set({ batchId: v, divisionId: "", semester: "", subjectId: "" })}>
          <SelectTrigger id="ctx-batch" className="w-full"><SelectValue placeholder="Select batch" /></SelectTrigger>
          <SelectContent>
            {batches.map((b) => {
              const dept = structure.departments.find((d) => d.id === b.departmentId);
              return <SelectItem key={b.id} value={b.id}>{b.name}{dept ? ` · ${dept.code}` : ""}</SelectItem>;
            })}
          </SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-division">Division</Label>
        <Select value={value.divisionId} onValueChange={(v) => set({ divisionId: v, subjectId: "" })} disabled={!value.batchId}>
          <SelectTrigger id="ctx-division" className="w-full"><SelectValue placeholder="Select division" /></SelectTrigger>
          <SelectContent>{divisions.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-semester">Semester</Label>
        <Select value={value.semester} onValueChange={(v) => set({ semester: v, subjectId: "" })} disabled={!value.batchId}>
          <SelectTrigger id="ctx-semester" className="w-full"><SelectValue placeholder="Select semester" /></SelectTrigger>
          <SelectContent>{semesters.map((s) => <SelectItem key={s.id} value={String(s.number)}>{s.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {withSubject && (
        <div className={field}>
          <Label htmlFor="ctx-subject">Subject</Label>
          <Select value={value.subjectId} onValueChange={(v) => set({ subjectId: v })} disabled={!value.semester || !value.divisionId}>
            <SelectTrigger id="ctx-subject" className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
            <SelectContent>{subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
