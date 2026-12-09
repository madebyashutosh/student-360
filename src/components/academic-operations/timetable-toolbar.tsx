"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { DatePicker } from "@/components/shared/date-picker";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { addDays } from "@/modules/academic-operations/engine";
import { dateToIso, isoToDate } from "./ops-ui";

export type TimetableView = "semester" | "week" | "day";
const VIEWS: { value: TimetableView; label: string }[] = [
  { value: "semester", label: "Semester" },
  { value: "week", label: "Week" },
  { value: "day", label: "Day" },
];

export function TimetableToolbar({ view, date }: { view: TimetableView; date: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function go(next: Record<string, string>) {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(next)) q.set(k, v);
    router.replace(`${pathname}?${q.toString()}`);
  }
  const step = view === "day" ? 1 : 7;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <ToggleGroup type="single" variant="outline" value={view} onValueChange={(v) => v && go({ view: v })} aria-label="Timetable view">
        {VIEWS.map((v) => <ToggleGroupItem key={v.value} value={v.value}>{v.label}</ToggleGroupItem>)}
      </ToggleGroup>
      {view !== "semester" && (
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" aria-label={view === "day" ? "Previous day" : "Previous week"} onClick={() => go({ date: addDays(date, -step) })}><ChevronLeft /></Button>
          <DatePicker className="w-44" value={isoToDate(date)} onChange={(d) => d && go({ date: dateToIso(d) })} />
          <Button variant="outline" size="icon" aria-label={view === "day" ? "Next day" : "Next week"} onClick={() => go({ date: addDays(date, step) })}><ChevronRight /></Button>
          <Button variant="ghost" size="sm" onClick={() => go({ date: dateToIso(new Date()) })}>Today</Button>
        </div>
      )}
    </div>
  );
}
