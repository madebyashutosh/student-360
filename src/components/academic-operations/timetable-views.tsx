"use client";

import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { addDays, weekdayOf, weekStart } from "@/modules/academic-operations/engine";
import { WEEKDAY_LABELS, formatTime, timeRange, type LectureStatusValue, type LectureView, type SlotView } from "@/modules/academic-operations/shared";
import type { DayInfo } from "@/modules/academic-operations/timetable";
import { ExtraTag, LectureStatusBadge, TypeTag, formatDay, formatShort } from "./ops-ui";

export interface ViewProps {
  lectures: LectureView[];
  days: DayInfo[];
  slots: SlotView[];
  showFaculty: boolean;
  onOpen: (lectureId: string) => void;
  /** Managers only: start adding a class on this date (and slot). */
  onAdd?: (date: string, slotId?: string) => void;
  onDay: (date: string) => void;
}

function byDay(lectures: LectureView[]): Map<string, LectureView[]> {
  const map = new Map<string, LectureView[]>();
  for (const l of lectures) map.set(l.date, [...(map.get(l.date) ?? []), l]);
  return map;
}

const STRIP: Record<LectureStatusValue, string> = {
  SCHEDULED: "border-l-informational",
  COMPLETED: "border-l-success",
  CANCELLED: "border-l-destructive",
  NOT_CONDUCTED: "border-l-warning",
};
const SHORT_STATUS: Record<LectureStatusValue, string | null> = { SCHEDULED: null, COMPLETED: "Done", CANCELLED: "Cancelled", NOT_CONDUCTED: "Not held" };

const DAY_LABEL: Partial<Record<DayInfo["kind"], string>> = { HOLIDAY: "Holiday", VACATION: "Vacation", NON_WORKING: "Non-working", SPECIAL_WORKING: "Special working day" };

/** One class. Required classes have a solid border; extra classes a dashed one with an Extra tag, so they never blend in. */
function LectureChip({ lecture, showFaculty, onOpen }: { lecture: LectureView; showFaculty: boolean; onOpen: (id: string) => void }) {
  const extra = lecture.kind === "EXTRA";
  const status = SHORT_STATUS[lecture.status];
  return (
    <button
      type="button"
      onClick={() => onOpen(lecture.id)}
      className={cn(
        "block w-full rounded-md border border-l-[3px] bg-card px-2 py-1 text-left text-xs transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        STRIP[lecture.status],
        extra && "border-dashed bg-muted/40",
      )}
      aria-label={`${lecture.subjectCode} ${lecture.type === "THEORY" ? "theory" : "practical"}${extra ? " extra class" : ""}, section ${lecture.sectionName}, ${formatDay(lecture.date)} ${timeRange(lecture.startMinutes, lecture.endMinutes)}, ${status ?? "scheduled"}`}
    >
      <span className={cn("flex flex-wrap items-center gap-1 font-medium", lecture.status === "CANCELLED" && "text-muted-foreground line-through")}>
        <span className="font-mono">{lecture.subjectCode}</span>
        <TypeTag type={lecture.type} />
        {extra && <ExtraTag />}
        {status && <span className="ml-auto text-[0.65rem] font-normal text-muted-foreground">{status}</span>}
      </span>
      <span className="block truncate text-muted-foreground">
        {lecture.sectionName}
        {showFaculty && ` · ${lecture.facultyName}`}
        {lecture.roomLabel && ` · ${lecture.roomLabel}`}
      </span>
    </button>
  );
}

function DayNote({ day }: { day: DayInfo | undefined }) {
  const text = day ? DAY_LABEL[day.kind] : undefined;
  if (!day || !text) return null;
  return (
    <span className={cn("block truncate text-[0.65rem] font-medium", day.kind === "SPECIAL_WORKING" ? "text-informational" : "text-warning")} title={day.label ?? text}>
      {day.label ?? text}
    </span>
  );
}

/** Lectures of one day as a time-ordered list. Used for the Day view and the mobile Week view. */
export function DayAgenda({ date, lectures, days, showFaculty, onOpen, onAdd }: Pick<ViewProps, "lectures" | "days" | "showFaculty" | "onOpen" | "onAdd"> & { date: string }) {
  const sorted = [...lectures.filter((l) => l.date === date)].sort((a, b) => a.startMinutes - b.startMinutes || a.subjectCode.localeCompare(b.subjectCode));
  const day = days.find((d) => d.date === date);
  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2">
        <h3 className="text-sm font-semibold">
          {formatDay(date)} <DayNote day={day} />
        </h3>
        {onAdd && (
          <button type="button" onClick={() => onAdd(date)} className="inline-flex items-center gap-1 text-xs text-informational hover:underline">
            <Plus className="size-3" /> Add class
          </button>
        )}
      </div>
      {sorted.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">{day && DAY_LABEL[day.kind] && day.kind !== "SPECIAL_WORKING" ? `No classes: ${day.label ?? DAY_LABEL[day.kind]}.` : "No classes scheduled."}</p>
      ) : (
        <ul className="divide-y">
          {sorted.map((l) => (
            <li key={l.id}>
              <button type="button" onClick={() => onOpen(l.id)} className="grid w-full grid-cols-[6.5rem_1fr_auto] items-center gap-3 px-4 py-2 text-left text-sm hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring">
                <span className="font-mono text-xs tabular-nums">{timeRange(l.startMinutes, l.endMinutes)}</span>
                <span className="min-w-0">
                  <span className={cn("flex flex-wrap items-center gap-1.5", l.status === "CANCELLED" && "text-muted-foreground line-through")}>
                    <span className="font-mono text-xs">{l.subjectCode}</span>
                    <span className="truncate">{l.subjectName}</span>
                    <TypeTag type={l.type} />
                    {l.kind === "EXTRA" && <ExtraTag />}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">
                    Section {l.sectionName} · {l.programLabel}
                    {showFaculty && ` · ${l.facultyName}`}
                    {l.roomLabel && ` · ${l.roomLabel}`}
                    {l.topic && ` · ${l.topic}`}
                  </span>
                </span>
                <LectureStatusBadge status={l.status} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WeekView({ start, lectures, days: dayInfo, slots, showFaculty, onOpen, onAdd }: ViewProps & { start: string }) {
  const byDate = byDay(lectures);
  const info = new Map(dayInfo.map((d) => [d.date, d]));
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => {
    const kind = info.get(d)?.kind;
    const teaches = kind === "WORKING" || kind === "SPECIAL_WORKING" || kind === "HOLIDAY" || kind === "VACATION" || kind === "NON_WORKING";
    return (weekdayOf(d) !== 0 && weekdayOf(d) !== 6) || byDate.has(d) || (teaches && (kind === "WORKING" || kind === "SPECIAL_WORKING"));
  });
  // Rows are the calendar's lecture slots, plus any time a class actually uses, so nothing is ever hidden.
  const rows = new Map<string, { id: string | null; start: number; end: number; label: string }>();
  for (const s of slots.filter((x) => x.kind === "LECTURE")) rows.set(`${s.startMinutes}-${s.endMinutes}`, { id: s.id, start: s.startMinutes, end: s.endMinutes, label: s.label ?? `Slot ${s.number}` });
  for (const l of lectures) if (!rows.has(`${l.startMinutes}-${l.endMinutes}`)) rows.set(`${l.startMinutes}-${l.endMinutes}`, { id: l.slotId, start: l.startMinutes, end: l.endMinutes, label: "Class" });
  const ordered = [...rows.values()].sort((a, b) => a.start - b.start);

  return (
    <>
      <div className="space-y-3 md:hidden">
        {days.map((d) => (
          <DayAgenda key={d} date={d} lectures={lectures} days={dayInfo} showFaculty={showFaculty} onOpen={onOpen} onAdd={onAdd} />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        {ordered.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No classes this week.</p>
        ) : (
          <table className="w-full min-w-[48rem] table-fixed border-collapse text-sm">
            <thead>
              <tr className="h-9 border-b bg-muted/40 text-left text-xs">
                <th className="w-28 px-3 font-medium">Slot</th>
                {days.map((d) => (
                  <th key={d} className="border-l px-2 py-1 font-medium">
                    {WEEKDAY_LABELS[weekdayOf(d)].slice(0, 3)} <span className="text-muted-foreground">{formatShort(d)}</span>
                    <DayNote day={info.get(d)} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ordered.map((slot) => (
                <tr key={`${slot.start}-${slot.end}`} className="border-b align-top last:border-b-0">
                  <td className="px-3 py-2 text-xs">
                    <span className="block font-medium">{slot.label}</span>
                    <span className="font-mono tabular-nums text-muted-foreground">{formatTime(slot.start)}–{formatTime(slot.end)}</span>
                  </td>
                  {days.map((d) => {
                    const here = (byDate.get(d) ?? []).filter((l) => l.startMinutes === slot.start && l.endMinutes === slot.end);
                    const kind = info.get(d)?.kind;
                    const open = onAdd && slot.id && (kind === "WORKING" || kind === "SPECIAL_WORKING");
                    return (
                      <td key={d} className="group relative space-y-1 border-l p-1.5">
                        {here.map((l) => (
                          <LectureChip key={l.id} lecture={l} showFaculty={showFaculty} onOpen={onOpen} />
                        ))}
                        {open && (
                          <button
                            type="button"
                            onClick={() => onAdd(d, slot.id ?? undefined)}
                            className="flex h-6 w-full items-center justify-center rounded-md text-muted-foreground opacity-0 hover:bg-accent focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring group-hover:opacity-100"
                            aria-label={`Add a class on ${formatDay(d)}, ${slot.label}`}
                          >
                            <Plus className="size-3.5" />
                          </button>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

const counts = (day: LectureView[]) => {
  const live = day.filter((l) => l.status !== "CANCELLED");
  return {
    required: live.filter((l) => l.kind === "BASELINE").length,
    extra: live.filter((l) => l.kind === "EXTRA").length,
    cancelled: day.length - live.length,
  };
};

/** Month grid: classes, extra classes, holidays, special working days and working days that have nothing scheduled. */
export function MonthView({ month, today, lectures, days: dayInfo, unscheduledSessions, showFaculty, onOpen, onAdd, onDay }: ViewProps & { month: string; today: string; unscheduledSessions: number }) {
  const byDate = byDay(lectures);
  const info = new Map(dayInfo.map((d) => [d.date, d]));
  const first = `${month}-01`;
  const gridStart = weekStart(first);
  const weeks: string[] = [];
  for (let w = gridStart; w.slice(0, 7) <= month; w = addDays(w, 7)) weeks.push(w);

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[44rem] table-fixed border-collapse text-sm">
        <thead>
          <tr className="h-9 border-b bg-muted/40 text-left text-xs">
            {[1, 2, 3, 4, 5, 6, 0].map((wd) => <th key={wd} className="border-l px-2 font-medium first:border-l-0">{WEEKDAY_LABELS[wd].slice(0, 3)}</th>)}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => (
            <tr key={w} className="border-b align-top last:border-b-0">
              {Array.from({ length: 7 }, (_, o) => addDays(w, o)).map((date) => {
                const inMonth = date.slice(0, 7) === month;
                const day = info.get(date);
                const here = (byDate.get(date) ?? []).sort((a, b) => a.startMinutes - b.startMinutes);
                const c = counts(here);
                const off = day && (day.kind === "HOLIDAY" || day.kind === "VACATION" || day.kind === "NON_WORKING");
                const gap = day && (day.kind === "WORKING" || day.kind === "SPECIAL_WORKING") && here.length === 0 && unscheduledSessions > 0 && date >= today;
                return (
                  <td key={date} className={cn("group h-28 border-l p-1.5 first:border-l-0", !inMonth && "bg-muted/30 text-muted-foreground", off && "bg-warning/5", day?.kind === "SPECIAL_WORKING" && "bg-informational/5")}>
                    <div className="flex items-center justify-between gap-1">
                      <button type="button" onClick={() => onDay(date)} className="text-xs font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring" aria-label={`Open ${formatDay(date)}`}>
                        {Number(date.slice(8))}
                      </button>
                      <span className="flex items-center gap-1 text-[0.65rem] tabular-nums">
                        {c.required > 0 && <span className="font-semibold text-informational" title="Required classes">{c.required}</span>}
                        {c.extra > 0 && <span className="rounded-sm border border-dashed px-1 text-muted-foreground" title="Extra classes">+{c.extra}</span>}
                        {c.cancelled > 0 && <span className="text-destructive" title="Cancelled">{c.cancelled}✕</span>}
                      </span>
                    </div>
                    <DayNote day={day} />
                    {gap && <span className="block truncate text-[0.65rem] text-muted-foreground" title="Working day with no class scheduled">No class scheduled</span>}
                    <div className="mt-1 space-y-0.5">
                      {here.slice(0, 2).map((l) => (
                        <button
                          key={l.id}
                          type="button"
                          onClick={() => onOpen(l.id)}
                          className={cn("flex w-full items-center gap-1 truncate rounded-sm border-l-2 px-1 text-left text-[0.7rem] hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring", STRIP[l.status], l.kind === "EXTRA" && "border-dashed italic")}
                        >
                          <span className="font-mono">{l.subjectCode}</span>
                          <span className="truncate text-muted-foreground">{formatTime(l.startMinutes)}{showFaculty ? ` · ${l.facultyName}` : ""}</span>
                        </button>
                      ))}
                      {here.length > 2 && (
                        <button type="button" onClick={() => onDay(date)} className="px-1 text-[0.7rem] text-informational hover:underline">+{here.length - 2} more</button>
                      )}
                      {onAdd && inMonth && (day?.kind === "WORKING" || day?.kind === "SPECIAL_WORKING") && here.length === 0 && (
                        <button type="button" onClick={() => onAdd(date)} className="flex items-center gap-0.5 px-1 text-[0.7rem] text-muted-foreground opacity-0 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100" aria-label={`Add a class on ${formatDay(date)}`}>
                          <Plus className="size-3" /> Add
                        </button>
                      )}
                    </div>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Weeks as rows and weekdays as columns; each cell counts the day's classes and opens the Day view. */
export function SemesterView({ lectures, days: dayInfo, range, onDay }: Pick<ViewProps, "lectures" | "days" | "onDay"> & { range: { start: string; end: string } }) {
  const byDate = byDay(lectures);
  const info = new Map(dayInfo.map((d) => [d.date, d]));
  const weeks: string[] = [];
  for (let w = weekStart(range.start); w <= range.end; w = addDays(w, 7)) weeks.push(w);
  const showWeekend = lectures.some((l) => [0, 6].includes(weekdayOf(l.date)));
  const dayOffsets = showWeekend ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4];

  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full min-w-[40rem] border-collapse text-sm">
        <thead>
          <tr className="h-9 border-b bg-muted/40 text-left text-xs">
            <th className="w-28 px-3 font-medium">Week of</th>
            {dayOffsets.map((o) => <th key={o} className="border-l px-2 font-medium">{WEEKDAY_LABELS[(o + 1) % 7].slice(0, 3)}</th>)}
            <th className="border-l px-2 text-right font-medium">Done</th>
          </tr>
        </thead>
        <tbody>
          {weeks.map((w) => {
            const weekLectures = dayOffsets.flatMap((o) => byDate.get(addDays(w, o)) ?? []);
            const done = weekLectures.filter((l) => l.status === "COMPLETED").length;
            return (
              <tr key={w} className="border-b last:border-b-0">
                <td className="px-3 py-1.5 text-xs">{formatShort(w)}</td>
                {dayOffsets.map((o) => {
                  const date = addDays(w, o);
                  const day = byDate.get(date) ?? [];
                  const kind = info.get(date)?.kind;
                  const c = counts(day);
                  const theory = day.filter((l) => l.type === "THEORY" && l.status !== "CANCELLED").length;
                  const practical = day.filter((l) => l.type === "PRACTICAL" && l.status !== "CANCELLED").length;
                  const out = date < range.start || date > range.end || kind === "OUTSIDE";
                  return (
                    <td key={o} className={cn("border-l px-2 py-1.5 text-xs", (kind === "HOLIDAY" || kind === "VACATION" || kind === "NON_WORKING") && "bg-warning/5")}>
                      {out ? (
                        <span className="text-muted-foreground">—</span>
                      ) : day.length === 0 ? (
                        <span className="text-muted-foreground" title={info.get(date)?.label ?? undefined}>{kind && DAY_LABEL[kind] && kind !== "SPECIAL_WORKING" ? "Off" : "—"}</span>
                      ) : (
                        <button type="button" onClick={() => onDay(date)} className="flex flex-wrap items-center gap-1 hover:underline focus-visible:ring-2 focus-visible:ring-ring" aria-label={`${formatDay(date)}: ${theory} theory, ${practical} practical${c.extra ? `, ${c.extra} extra` : ""}${c.cancelled ? `, ${c.cancelled} cancelled` : ""}`}>
                          {theory > 0 && <span className="font-semibold text-informational">{theory}T</span>}
                          {practical > 0 && <span className="font-semibold text-warning">{practical}P</span>}
                          {c.extra > 0 && <span className="rounded-sm border border-dashed px-1 text-muted-foreground">+{c.extra}</span>}
                          {c.cancelled > 0 && <span className="text-destructive">{c.cancelled}✕</span>}
                        </button>
                      )}
                    </td>
                  );
                })}
                <td className="border-l px-2 py-1.5 text-right text-xs tabular-nums">{done}/{weekLectures.length}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
