"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { AcademicFilterOptions } from "@/modules/academics/shared";

const ALL = "__all__";
const KEYS = ["school", "dept", "batch", "division", "semester"] as const;

/** URL-driven filters: the server page re-renders with the chosen cohort. */
export function AcademicFilters({ options }: { options: AcademicFilterOptions }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(key: (typeof KEYS)[number], value: string) {
    const next = new URLSearchParams(params.toString());
    if (value === ALL) next.delete(key);
    else next.set(key, value);
    router.replace(`${pathname}?${next.toString()}`);
  }
  const active = KEYS.some((k) => params.get(k));

  const fields = [
    { key: "school", label: "School", items: options.schools.map((s) => ({ value: s.id, label: s.name })) },
    { key: "dept", label: "Department", items: options.departments.map((d) => ({ value: d.id, label: d.name })) },
    { key: "batch", label: "Batch", items: options.batches.map((b) => ({ value: b, label: b })) },
    { key: "division", label: "Division", items: options.divisions.map((d) => ({ value: d, label: d })) },
    { key: "semester", label: "Semester", items: options.semesters.map((s) => ({ value: String(s), label: `Semester ${s}` })) },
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
