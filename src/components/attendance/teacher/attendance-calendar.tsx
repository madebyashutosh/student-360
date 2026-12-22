import { ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { CLASS_STATE_LABELS, type ClassAttendanceState, type TeacherClass } from "@/modules/attendance/shared";
import { dayState, groupByDate, monthCells, shiftMonth } from "./calendar-math";

const DOT: Record<ClassAttendanceState, string> = {
  DONE: "bg-success/60",
  DRAFT: "bg-warning/60",
  PENDING: "bg-warning/60",
  UPCOMING: "bg-warning/25",
  MISSED: "bg-destructive/50",
};
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const LEGEND: { state: ClassAttendanceState | "NONE"; label: string }[] = [
  { state: "DONE", label: "Attendance taken" },
  { state: "PENDING", label: "Waiting for attendance" },
  { state: "MISSED", label: "Missed" },
  { state: "NONE", label: "No class" },
];

const monthTitle = (month: string) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(undefined, { month: "long", year: "numeric", timeZone: "UTC" });
const dayLabel = (iso: string, classes: TeacherClass[]) => {
  const date = new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
  if (!classes.length) return `${date}, no classes`;
  const state = dayState(classes);
  return `${date}, ${classes.length} ${classes.length === 1 ? "class" : "classes"}${state ? `, ${CLASS_STATE_LABELS[state].toLowerCase()}` : ""}`;
};

/** A month of the teacher's classes. Each day is a link; the colour says whether attendance needs attention. */
export function AttendanceCalendar({ month, classes, selected, today }: { month: string; classes: TeacherClass[]; selected: string | null; today: string }) {
  const byDate = groupByDate(classes);
  const href = (m: string, date?: string) => `/attendance?month=${m}${date ? `&date=${date}` : ""}`;
  return (
    <section aria-label="Attendance calendar" className="rounded-lg border bg-card">
      <div className="flex items-center justify-between border-b px-3 py-2">
        <h2 className="text-base font-semibold">{monthTitle(month)}</h2>
        <div className="flex items-center gap-1">
          <Link href={href(shiftMonth(month, -1))} aria-label="Previous month" className="inline-flex size-9 items-center justify-center rounded-md border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ChevronLeft className="size-4" /></Link>
          <Link href={href(today.slice(0, 7), today)} className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring">Today</Link>
          <Link href={href(shiftMonth(month, 1))} aria-label="Next month" className="inline-flex size-9 items-center justify-center rounded-md border hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"><ChevronRight className="size-4" /></Link>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-px p-2 text-center">
        {WEEKDAYS.map((d) => <div key={d} className="py-1 text-xs font-medium text-muted-foreground">{d}</div>)}
        {monthCells(month).map((iso, i) => {
          if (!iso) return <div key={`pad-${i}`} aria-hidden />;
          const cs = byDate.get(iso) ?? [];
          const state = dayState(cs);
          return (
            <Link
              key={iso}
              href={href(month, iso)}
              prefetch={false}
              aria-label={dayLabel(iso, cs)}
              aria-current={iso === selected ? "date" : undefined}
              className={cn(
                "flex min-h-14 flex-col items-center justify-center gap-1 rounded-md border border-transparent text-sm tabular-nums hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring sm:min-h-16",
                iso === selected && "border-border bg-muted font-semibold",
                iso === today && iso !== selected && "border-border font-semibold",
                !cs.length && "text-muted-foreground",
              )}
            >
              {Number(iso.slice(8))}
              <span aria-hidden className={cn("size-1.5 rounded-md", state ? DOT[state] : "bg-muted-foreground/15")} />
            </Link>
          );
        })}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 border-t px-3 py-2 text-xs text-muted-foreground">
        {LEGEND.map((l) => (
          <li key={l.label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-1.5 rounded-md", l.state === "NONE" ? "bg-muted-foreground/15" : DOT[l.state])} />
            {l.label}
          </li>
        ))}
      </ul>
    </section>
  );
}
