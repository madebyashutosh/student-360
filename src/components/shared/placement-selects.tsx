"use client";

import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StructureTree } from "@/modules/institution/shared";

export interface Placement {
  departmentId: string;
  programId: string;
  /** Admission year as text; narrows the sections of the program. */
  admissionYear: string;
  sectionId: string;
  semester: string;
}

export const emptyPlacement = (): Placement => ({ departmentId: "", programId: "", admissionYear: "", sectionId: "", semester: "" });

interface Props {
  tree: StructureTree;
  value: Placement;
  onChange: (next: Placement) => void;
  /** Which dependent fields to show. Department is always shown. */
  show?: { program?: boolean; year?: boolean; section?: boolean; semester?: boolean };
  errors?: Record<string, string | undefined>;
  idPrefix: string;
  disabled?: boolean;
  /** Keep the department fixed (e.g. when editing an existing record). */
  lockDepartment?: boolean;
}

/**
 * Department → program → admission year → section, and department → semester, driven by the configured structure.
 * Only active entries are offered, and changing an upstream choice clears the incompatible downstream ones.
 */
export function PlacementSelects({ tree, value, onChange, show = { program: true, year: true, semester: true }, errors = {}, idPrefix, disabled, lockDepartment }: Props) {
  const departments = useMemo(() => tree.departments.filter((d) => d.isActive || d.id === value.departmentId), [tree.departments, value.departmentId]);
  const programs = useMemo(() => tree.programs.filter((p) => p.isActive && p.departmentId === value.departmentId), [tree.programs, value.departmentId]);
  const years = useMemo(() => [...new Set(tree.sections.filter((c) => c.isActive && c.programId === value.programId).map((c) => c.admissionYear))].sort((a, b) => b - a), [tree.sections, value.programId]);
  const sections = useMemo(
    () => tree.sections.filter((s) => s.isActive && s.programId === value.programId && String(s.admissionYear) === value.admissionYear),
    [tree.sections, value.programId, value.admissionYear],
  );
  const semesters = useMemo(() => tree.semesters.filter((m) => (m.isActive || String(m.number) === value.semester) && m.departmentId === value.departmentId), [tree.semesters, value.departmentId, value.semester]);

  const error = (key: string) => errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>;

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-department`}>Department</Label>
        <Select value={value.departmentId} onValueChange={(v) => onChange({ ...emptyPlacement(), departmentId: v })} disabled={disabled || lockDepartment}>
          <SelectTrigger id={`${idPrefix}-department`} className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
          <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
        </Select>
        {error("departmentId")}
      </div>
      {show.program && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-program`}>Program</Label>
          <Select value={value.programId} onValueChange={(v) => onChange({ ...value, programId: v, admissionYear: "", sectionId: "" })} disabled={disabled || !value.departmentId}>
            <SelectTrigger id={`${idPrefix}-program`} className="w-full"><SelectValue placeholder={value.departmentId ? "Select program" : "Select a department first"} /></SelectTrigger>
            <SelectContent>{programs.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
          </Select>
          {error("programId")}
        </div>
      )}
      {show.year && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-year`}>Admission year</Label>
          <Select value={value.admissionYear} onValueChange={(v) => onChange({ ...value, admissionYear: v, sectionId: "" })} disabled={disabled || !value.programId}>
            <SelectTrigger id={`${idPrefix}-year`} className="w-full"><SelectValue placeholder={value.programId ? "Select admission year" : "Select a program first"} /></SelectTrigger>
            <SelectContent>{years.map((y) => <SelectItem key={y} value={String(y)}>{y}</SelectItem>)}</SelectContent>
          </Select>
          {error("admissionYear")}
        </div>
      )}
      {show.section && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-section`}>Section (optional)</Label>
          <Select value={value.sectionId || "__all__"} onValueChange={(v) => onChange({ ...value, sectionId: v === "__all__" ? "" : v })} disabled={disabled || !value.admissionYear}>
            <SelectTrigger id={`${idPrefix}-section`} className="w-full"><SelectValue placeholder="Select an admission year first" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All sections</SelectItem>
              {sections.map((d) => <SelectItem key={d.id} value={d.id}>Section {d.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {error("sectionId")}
        </div>
      )}
      {show.semester && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-semester`}>Semester</Label>
          <Select value={value.semester} onValueChange={(v) => onChange({ ...value, semester: v })} disabled={disabled || !value.departmentId}>
            <SelectTrigger id={`${idPrefix}-semester`} className="w-full"><SelectValue placeholder={value.departmentId ? "Select semester" : "Select a department first"} /></SelectTrigger>
            <SelectContent>{semesters.map((m) => <SelectItem key={m.id} value={String(m.number)}>{m.name}</SelectItem>)}</SelectContent>
          </Select>
          {error("semester")}
        </div>
      )}
    </>
  );
}
