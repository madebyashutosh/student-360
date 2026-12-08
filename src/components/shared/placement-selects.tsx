"use client";

import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { StructureTree } from "@/modules/institution/shared";

export interface Placement {
  departmentId: string;
  batch: string;
  division: string;
  semester: string;
}

interface Props {
  tree: StructureTree;
  value: Placement;
  onChange: (next: Placement) => void;
  /** Which dependent fields to show. Department is always shown. */
  show?: { batch?: boolean; division?: boolean; semester?: boolean };
  errors?: Record<string, string | undefined>;
  idPrefix: string;
  disabled?: boolean;
  /** Keep the department fixed (e.g. when editing an existing record). */
  lockDepartment?: boolean;
}

/**
 * Department → batch → division and department → semester, driven by the configured structure.
 * Only active entries are offered, and changing an upstream choice clears the incompatible downstream ones.
 */
export function PlacementSelects({ tree, value, onChange, show = { batch: true, semester: true }, errors = {}, idPrefix, disabled, lockDepartment }: Props) {
  const departments = useMemo(() => tree.departments.filter((d) => d.isActive || d.id === value.departmentId), [tree.departments, value.departmentId]);
  const batches = useMemo(() => tree.batches.filter((b) => b.isActive && b.departmentId === value.departmentId), [tree.batches, value.departmentId]);
  const batch = batches.find((b) => b.name === value.batch);
  const divisions = useMemo(() => tree.divisions.filter((d) => d.isActive && d.batchId === batch?.id), [tree.divisions, batch?.id]);
  const semesters = useMemo(() => tree.semesters.filter((m) => (m.isActive || String(m.number) === value.semester) && m.departmentId === value.departmentId), [tree.semesters, value.departmentId, value.semester]);

  const error = (key: string) => errors[key] && <p className="text-xs text-destructive">{errors[key]}</p>;

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-department`}>Department</Label>
        <Select value={value.departmentId} onValueChange={(v) => onChange({ departmentId: v, batch: "", division: "", semester: "" })} disabled={disabled || lockDepartment}>
          <SelectTrigger id={`${idPrefix}-department`} className="w-full"><SelectValue placeholder="Select department" /></SelectTrigger>
          <SelectContent>{departments.map((d) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}</SelectContent>
        </Select>
        {error("departmentId")}
      </div>
      {show.batch && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-batch`}>Batch</Label>
          <Select value={value.batch} onValueChange={(v) => onChange({ ...value, batch: v, division: "" })} disabled={disabled || !value.departmentId}>
            <SelectTrigger id={`${idPrefix}-batch`} className="w-full"><SelectValue placeholder={value.departmentId ? "Select batch" : "Select a department first"} /></SelectTrigger>
            <SelectContent>{batches.map((b) => <SelectItem key={b.id} value={b.name}>{b.name}</SelectItem>)}</SelectContent>
          </Select>
          {error("batch")}
        </div>
      )}
      {show.division && (
        <div className="space-y-1.5">
          <Label htmlFor={`${idPrefix}-division`}>Division (optional)</Label>
          <Select value={value.division || "__all__"} onValueChange={(v) => onChange({ ...value, division: v === "__all__" ? "" : v })} disabled={disabled || !batch}>
            <SelectTrigger id={`${idPrefix}-division`} className="w-full"><SelectValue placeholder="Select a batch first" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">All divisions</SelectItem>
              {divisions.map((d) => <SelectItem key={d.id} value={d.name}>{d.name}</SelectItem>)}
            </SelectContent>
          </Select>
          {error("division")}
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
