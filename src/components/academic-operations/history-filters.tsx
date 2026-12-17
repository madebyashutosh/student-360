"use client";

import { X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { HISTORY_CATEGORIES, HISTORY_CATEGORY_LABELS } from "@/modules/academic-operations/shared";
import { dateToIso, isoToDate } from "./ops-ui";

const ALL = "__all__";

/** Category and date range of the Change History, kept in the URL; any change returns to the first page. */
export function HistoryFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function set(patch: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    next.delete("page");
    router.replace(`${pathname}?${next}`);
  }
  const from = params.get("from");
  const to = params.get("to");
  const active = ["category", "from", "to", "section", "subject"].some((k) => params.get(k));

  return (
    <div className="flex flex-wrap items-center gap-2" role="search" aria-label="Filter the change history">
      <Select value={params.get("category") ?? ALL} onValueChange={(v) => set({ category: v === ALL ? null : v })}>
        <SelectTrigger className="h-9 w-80" aria-label="What changed"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL}>Everything</SelectItem>
          {HISTORY_CATEGORIES.map((c) => <SelectItem key={c} value={c}>{HISTORY_CATEGORY_LABELS[c]}</SelectItem>)}
        </SelectContent>
      </Select>
      <DatePicker className="w-44" placeholder="From date" value={from ? isoToDate(from) : undefined} onChange={(d) => set({ from: d ? dateToIso(d) : null })} />
      <DatePicker className="w-44" placeholder="To date" value={to ? isoToDate(to) : undefined} onChange={(d) => set({ to: d ? dateToIso(d) : null })} />
      {active && <Button variant="ghost" size="sm" onClick={() => router.replace(pathname)}><X /> Clear</Button>}
    </div>
  );
}
