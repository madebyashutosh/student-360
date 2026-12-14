"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ELIGIBILITY_LABELS, ELIGIBILITY_STATUSES, type AttendanceFilterOptions } from "@/modules/attendance/shared";

const ALL = "__all__";
type Key = "academicYear" | "dept" | "batch" | "division" | "semester" | "subject" | "status";
const DOWNSTREAM: Partial<Record<Key, Key[]>> = { dept: ["batch", "division", "semester", "subject"], batch: ["division"], semester: ["subject"] };

/** URL-driven filters. Each choice is narrowed by the ones before it, so a combination that cannot exist cannot be selected. */
export function AttendanceFilters({ options, withStatus = false }: { options: AttendanceFilterOptions; withStatus?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: Key, value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === ALL) next.delete(key);
    else next.set(key, value);
    for (const k of DOWNSTREAM[key] ?? []) next.delete(k);
    router.replace(`${pathname}?${next.toString()}`);
  }

  const dept = params.get("dept");
  const batch = params.get("batch");
  const semester = params.get("semester");
  const { structure, subjects, academicYears } = options;
  const batches = structure.batches.filter((b) => !dept || b.departmentId === dept);
  const divisions = structure.divisions.filter((d) => (batch ? d.batchId === batch : batches.some((b) => b.id === d.batchId)));
  const semesterNumbers = [...new Set(structure.semesters.filter((s) => !dept || s.departmentId === dept).map((s) => s.number))].sort((a, b) => a - b);
  const subjectChoices = subjects.filter((s) => s.offerings.some((o) => (!dept || o.departmentId === dept) && (!semester || o.semester === Number(semester))));

  const fields: { key: Key; label: string; plural: string; items: { value: string; label: string }[] }[] = [
    { key: "academicYear", label: "Academic year", plural: "academic years", items: academicYears.map((y) => ({ value: y, label: y })) },
    { key: "dept", label: "Department", plural: "departments", items: structure.departments.map((d) => ({ value: d.id, label: d.name })) },
    { key: "batch", label: "Batch", plural: "batches", items: batches.map((b) => ({ value: b.id, label: b.name })) },
    { key: "division", label: "Division", plural: "divisions", items: divisions.map((d) => ({ value: d.id, label: d.name })) },
    { key: "semester", label: "Semester", plural: "semesters", items: semesterNumbers.map((n) => ({ value: String(n), label: `Semester ${n}` })) },
    { key: "subject", label: "Subject", plural: "subjects", items: subjectChoices.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })) },
  ];
  if (withStatus) {
    fields.push({ key: "status", label: "Eligibility", plural: "statuses", items: ELIGIBILITY_STATUSES.map((s) => ({ value: s, label: ELIGIBILITY_LABELS[s] })) });
  }
  const active = fields.some((f) => params.get(f.key));

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter attendance">
      {fields.map((f) => (
        <Select key={f.key} value={params.get(f.key) ?? ALL} onValueChange={(v) => set(f.key, v)}>
          <SelectTrigger className="h-9 w-44" aria-label={f.label}>
            <SelectValue placeholder={f.label} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All {f.plural}</SelectItem>
            {f.items.map((i) => (
              <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {active && (
        <Button variant="ghost" size="sm" onClick={() => router.replace(pathname)}>
          <X /> Clear
        </Button>
      )}
    </div>
  );
}
