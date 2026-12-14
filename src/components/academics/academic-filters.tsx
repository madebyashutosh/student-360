"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AcademicFilterOptions } from "@/modules/academics/shared";
import { FILTER_DOWNSTREAM, narrowStructure } from "@/modules/institution/shared";

const ALL = "__all__";
const KEYS = ["school", "dept", "program", "year", "section", "semester"] as const;

/** URL-driven filters: the server page re-renders with the chosen filters. */
export function AcademicFilters({ options }: { options: AcademicFilterOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: (typeof KEYS)[number], value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === ALL) next.delete(key);
    else next.set(key, value);
    for (const k of FILTER_DOWNSTREAM[key] ?? []) next.delete(k);
    router.replace(`${pathname}?${next.toString()}`);
  }
  const active = KEYS.some((k) => params.get(k));

  const narrowed = narrowStructure(options.structure, { school: params.get("school"), dept: params.get("dept"), program: params.get("program"), year: params.get("year") });
  const fields = [
    { key: "school", label: "School", items: options.schools.map((s) => ({ value: s.id, label: s.name })) },
    { key: "dept", label: "Department", items: narrowed.departments.map((d) => ({ value: d.id, label: d.name })) },
    { key: "program", label: "Program", items: narrowed.programs.map((p) => ({ value: p.id, label: p.name })) },
    { key: "year", label: "Admission year", items: narrowed.years.map((y) => ({ value: String(y), label: String(y) })) },
    { key: "section", label: "Section", items: narrowed.sections },
    { key: "semester", label: "Semester", items: narrowed.semesters.map((s) => ({ value: String(s), label: `Semester ${s}` })) },
  ] as const;

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter academic records">
      {fields.map((f) => (
        <Select key={f.key} value={params.get(f.key) ?? ALL} onValueChange={(v) => set(f.key, v)}>
          <SelectTrigger className="h-9 w-44" aria-label={f.label}><SelectValue placeholder={f.label} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All {f.label.toLowerCase()}s</SelectItem>
            {f.items.map((i) => <SelectItem key={i.value} value={i.value}>{i.label}</SelectItem>)}
          </SelectContent>
        </Select>
      ))}
      {active && (
        <Button variant="ghost" size="sm" onClick={() => router.replace(pathname)}><X /> Clear</Button>
      )}
    </div>
  );
}
