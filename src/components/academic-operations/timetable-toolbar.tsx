"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/modules/academic-operations/engine";
import { dateToIso, isoToDate } from "./ops-ui";

export type TimetableView = "week" | "day" | "month" | "semester";
export const TIMETABLE_VIEWS: { value: TimetableView; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
  { value: "month", label: "Month" },
  { value: "semester", label: "Semester" },
];

/** The first day of the month before or after a date. */
export function shiftMonth(date: string, by: number): string {
  const d = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 10);
}

/** View switcher and date navigation. The view and date live in the URL, so every view is linkable and server-rendered. */
export function TimetableToolbar({ view, date }: { view: TimetableView; date: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function go(next: Record<string, string>) {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) q.set(k, v);
    router.replace(`${pathname}?${q.toString()}`);
  }
  const step = (direction: 1 | -1) => (view === "month" ? shiftMonth(date, direction) : addDays(date, direction * (view === "day" ? 1 : 7)));
  const unit = view === "day" ? "day" : view === "month" ? "month" : "week";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup type="single" variant="outline" value={view} onValueChange={(v) => v && go({ view: v })} aria-label="Timetable view">
        {TIMETABLE_VIEWS.map((v) => <ToggleGroupItem key={v.value} value={v.value}>{v.label}</ToggleGroupItem>)}
      </ToggleGroup>
      {view !== "semester" && (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={`Previous ${unit}`} onClick={() => go({ date: step(-1) })}><ChevronLeft /></Button>
          <DatePicker className="w-44" value={isoToDate(date)} onChange={(d) => d && go({ date: dateToIso(d) })} />
          <Button variant="outline" size="icon" aria-label={`Next ${unit}`} onClick={() => go({ date: step(1) })}><ChevronRight /></Button>
          <Button variant="ghost" size="sm" onClick={() => go({ date: dateToIso(new Date()) })}>Today</Button>
        </div>
      )}
    </div>
  );
}
