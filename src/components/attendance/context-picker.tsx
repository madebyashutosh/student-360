"use client";

import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AttendanceOptions } from "@/modules/attendance/shared";

export interface PickedContext {
  academicYear: string;
  programId: string;
  sectionId: string;
  semester: string;
  subjectId: string;
}

export const emptyContext = (options: AttendanceOptions): PickedContext => ({
  academicYear: options.academicYears[0] ?? "",
  programId: "",
  sectionId: "",
  semester: "",
  subjectId: "",
});

/**
 * Academic year, program, section, semester and (optionally) subject. Each choice narrows the next;
 * faculty without unrestricted access only see the subjects and sections assigned to them.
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
  const section = structure.sections.find((x) => x.id === value.sectionId);
  const program = structure.programs.find((p) => p.id === value.programId);
  const programs = structure.programs.filter((p) => !assigned || assigned.some((a) => structure.sections.some((x) => x.id === a.sectionId && x.programId === p.id)));
  const sections = structure.sections.filter((x) => x.programId === value.programId && (!assigned || assigned.some((a) => a.sectionId === x.id)));
  const semesters = structure.semesters.filter((s) => program && s.departmentId === program.departmentId);
  const subjects = options.subjects.filter(
    (s) =>
      program &&
      s.offerings.some(
        (o) =>
          o.departmentId === program.departmentId &&
          String(o.semester) === value.semester &&
          (!o.programId || o.programId === value.programId) &&
          (!o.admissionYear || o.admissionYear === section?.admissionYear) &&
          (!o.sectionId || o.sectionId === value.sectionId) &&
          (!o.academicYear || o.academicYear === value.academicYear),
      ) &&
      (!assigned || !value.sectionId || assigned.some((a) => a.subjectId === s.id && a.sectionId === value.sectionId)),
  );

  const set = (patch: Partial<PickedContext>) => onChange({ ...value, ...patch });
  const field = "space-y-1.5";

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div className={field}>
        <Label htmlFor="ctx-year">Academic year</Label>
        <Select value={value.academicYear} onValueChange={(v) => set({ academicYear: v, programId: "", sectionId: "", semester: "", subjectId: "" })}>
          <SelectTrigger id="ctx-year" className="w-full"><SelectValue placeholder="Select year" /></SelectTrigger>
          <SelectContent>{options.academicYears.map((y) => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-program">Program</Label>
        <Select value={value.programId} onValueChange={(v) => set({ programId: v, sectionId: "", semester: "", subjectId: "" })}>
          <SelectTrigger id="ctx-program" className="w-full"><SelectValue placeholder="Select program" /></SelectTrigger>
          <SelectContent>{programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-section">Section</Label>
        <Select value={value.sectionId} onValueChange={(v) => set({ sectionId: v, subjectId: "" })} disabled={!value.programId}>
          <SelectTrigger id="ctx-section" className="w-full"><SelectValue placeholder="Select section" /></SelectTrigger>
          <SelectContent>{sections.map((d) => <SelectItem key={d.id} value={d.id}>Section {d.name} · {d.admissionYear}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      <div className={field}>
        <Label htmlFor="ctx-semester">Semester</Label>
        <Select value={value.semester} onValueChange={(v) => set({ semester: v, subjectId: "" })} disabled={!value.programId}>
          <SelectTrigger id="ctx-semester" className="w-full"><SelectValue placeholder="Select semester" /></SelectTrigger>
          <SelectContent>{semesters.map((s) => <SelectItem key={s.id} value={String(s.number)}>{s.name}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {withSubject && (
        <div className={field}>
          <Label htmlFor="ctx-subject">Subject</Label>
          <Select value={value.subjectId} onValueChange={(v) => set({ subjectId: v })} disabled={!value.semester || !value.sectionId}>
            <SelectTrigger id="ctx-subject" className="w-full"><SelectValue placeholder="Select subject" /></SelectTrigger>
            <SelectContent>{subjects.map((s) => <SelectItem key={s.id} value={s.id}>{s.code} · {s.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
      )}
    </div>
  );
}
