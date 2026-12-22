"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { UrlFilters } from "@/components/shared/url-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { STATUS_LABELS, ATTENDANCE_STATUSES } from "@/modules/attendance/shared";
import type { AnalyticsOptions } from "@/modules/attendance";

/** Filters kept in the URL. Only the choices the server put in `options` are offered; the server enforces them again. */
export function AnalyticsFilters({ options, threshold }: { options: AnalyticsOptions; threshold: number | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const [value, setValue] = useState(params.get("threshold") ?? "");

  const applyThreshold = () => {
    const next = new URLSearchParams(params.toString());
    if (value.trim()) next.set("threshold", value.trim());
    else next.delete("threshold");
    startTransition(() => router.replace(`${pathname}?${next}`, { scroll: false }));
  };

  return (
    <div className="space-y-2">
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "section", label: "Section", all: "All sections", options: options.sections.map((s) => ({ value: s.id, label: s.label })), width: "w-64" },
          { key: "subject", label: "Subject", all: "All subjects", options: options.subjects.map((s) => ({ value: s.id, label: `${s.code} · ${s.name}` })), width: "w-60" },
          ...(options.canFilterBatch ? [{ key: "batch", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" }] : []),
          { key: "status", label: "Attendance status", all: "Any status", options: ATTENDANCE_STATUSES.map((s) => ({ value: s, label: STATUS_LABELS[s] })), width: "w-40" },
        ]}
      >
        <DateRangeFilter />
      </UrlFilters>
      <form className="flex items-center gap-2 text-sm" onSubmit={(e) => { e.preventDefault(); applyThreshold(); }}>
        <label htmlFor="threshold" className="text-muted-foreground">Flag students below</label>
        <Input id="threshold" inputMode="numeric" className="h-8 w-20" placeholder={threshold === null ? "e.g. 75" : String(threshold)} value={value} onChange={(e) => setValue(e.target.value)} aria-describedby="threshold-help" />
        <span aria-hidden>%</span>
        <Button type="submit" variant="outline" size="sm">Apply</Button>
        <span id="threshold-help" className="text-xs text-muted-foreground">{value.trim() ? "Custom minimum" : "Leave empty to use the institutional minimum"}</span>
      </form>
    </div>
  );
}
