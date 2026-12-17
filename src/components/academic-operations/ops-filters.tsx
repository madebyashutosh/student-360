"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { LECTURE_STATUSES, LECTURE_TYPES, STATUS_LABELS, TYPE_LABELS, type FilterOptions } from "@/modules/academic-operations/shared";

const ALL = "__all__";
export type OpsFilterKey = "calendarId" | "academicYear" | "dept" | "program" | "section" | "semester" | "subject" | "faculty" | "kind" | "type" | "status";
const DOWNSTREAM: Partial<Record<OpsFilterKey, OpsFilterKey[]>> = { dept: ["program", "section", "subject"], program: ["section"], semester: ["subject"] };

/** URL-driven filters, each narrowed by the ones before it. `keys` picks which controls appear. */
export function OpsFilters({ options, keys, keep = [], defaults = {} }: { options: FilterOptions; keys: OpsFilterKey[]; keep?: string[]; defaults?: Partial<Record<OpsFilterKey, string>> }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: OpsFilterKey, value: string) {
    const next = new URLSearchParams(params.toString());
    // "All" is written explicitly when the page opens on a default (such as the current semester), so it stays chosen.
    if (value === ALL && defaults[key]) next.set(key, "all");
    else if (value === ALL) next.delete(key);
    else next.set(key, value);
    for (const k of DOWNSTREAM[key] ?? []) next.delete(k);
    for (const k of ["page", "xpage"]) next.delete(k);
    router.replace(`${pathname}?${next.toString()}`);
  }

  const dept = params.get("dept");
  const program = params.get("program");
  const semester = params.get("semester");
  const programs = options.programs.filter((p) => !dept || p.departmentId === dept);
  const sections = options.sections.filter((s) => (program ? s.programId === program : programs.some((p) => p.id === s.programId)));
  const subjects = options.subjects.filter((s) => (!dept || s.departmentId === dept) && (!semester || s.semester === Number(semester)));

  const all: Record<OpsFilterKey, { label: string; plural: string; items: { value: string; label: string }[] }> = {
    calendarId: { label: "Calendar", plural: "calendars", items: options.calendars.map((c) => ({ value: c.id, label: `${c.departmentName} · ${c.academicYear} · Sem ${c.semester}` })) },
    academicYear: { label: "Academic year", plural: "academic years", items: options.academicYears.map((y) => ({ value: y, label: y })) },
    dept: { label: "Department", plural: "departments", items: options.departments.map((d) => ({ value: d.id, label: d.name })) },
    program: { label: "Program", plural: "programs", items: programs.map((p) => ({ value: p.id, label: p.name })) },
    section: { label: "Section", plural: "sections", items: sections.map((s) => ({ value: s.id, label: s.label })) },
    semester: { label: "Semester", plural: "semesters", items: options.semesters.map((n) => ({ value: String(n), label: `Semester ${n}` })) },
    subject: { label: "Subject", plural: "subjects", items: subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })) },
    faculty: { label: "Faculty", plural: "faculty", items: options.faculty.map((f) => ({ value: f.id, label: f.name })) },
    kind: { label: "Class type", plural: "class types", items: [{ value: "BASELINE", label: "Required" }, { value: "EXTRA", label: "Extra" }] },
    type: { label: "Theory / Practical", plural: "formats", items: LECTURE_TYPES.map((t) => ({ value: t, label: TYPE_LABELS[t] })) },
    status: { label: "Class status", plural: "statuses", items: LECTURE_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })) },
  };
  const fields = keys.filter((k) => k !== "faculty" || options.faculty.length > 0);
  const active = fields.some((k) => params.get(k));

  function clear() {
    const next = new URLSearchParams();
    for (const k of keep) {
      const v = params.get(k);
      if (v) next.set(k, v);
    }
    router.replace(next.size ? `${pathname}?${next.toString()}` : pathname);
  }

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter">
      {fields.map((key) => (
        <Select key={key} value={(params.get(key) === "all" ? ALL : params.get(key)) ?? defaults[key] ?? ALL} onValueChange={(v) => set(key, v)}>
          <SelectTrigger className="h-9 w-44" aria-label={all[key].label}>
            <SelectValue placeholder={all[key].label} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All {all[key].plural}</SelectItem>
            {all[key].items.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      ))}
      {active && (
        <Button variant="ghost" size="sm" onClick={clear}>
          <X /> Clear
        </Button>
      )}
    </div>
  );
}
