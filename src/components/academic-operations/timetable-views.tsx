import Link from "next/link";
import { cn } from "@/lib/utils";
import { addDays, weekdayOf, weekStart } from "@/modules/academic-operations/engine";
import { WEEKDAY_LABELS, formatTime, timeRange, type LectureStatusValue, type LectureView } from "@/modules/academic-operations/shared";
import { ExtraTag, LectureStatusBadge, TypeTag, formatDay, formatShort } from "./ops-ui";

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

function LectureChip({ lecture, showFaculty }: { lecture: LectureView; showFaculty: boolean }) {
  const struck = lecture.status === "CANCELLED";
  return (
    <div className={cn("rounded-md border border-l-[3px] bg-card px-2 py-1 text-xs", STRIP[lecture.status])}>
      <div className={cn("flex flex-wrap items-center gap-1 font-medium", struck && "text-muted-foreground line-through")}>
        <span className="font-mono">{lecture.subjectCode}</span>
        <TypeTag type={lecture.type} />
        {lecture.kind === "EXTRA" && <ExtraTag />}
      </div>
      <div className="truncate text-muted-foreground">
        {lecture.sectionName}
        {showFaculty && ` · ${lecture.facultyName}`}
        {lecture.roomLabel && ` · ${lecture.roomLabel}`}
      </div>
    </div>
  );
}

/** Lectures of one day as a time-ordered list. Used for the Day view and the mobile Week view. */
export function DayAgenda({ date, lectures, showFaculty }: { date: string; lectures: LectureView[]; showFaculty: boolean }) {
  const sorted = [...lectures].sort((a, b) => a.startMinutes - b.startMinutes || a.subjectCode.localeCompare(b.subjectCode));
  return (
    <div className="rounded-lg border bg-card">
      <h3 className="border-b px-4 py-2 text-sm font-semibold">{formatDay(date)}</h3>
      {sorted.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">No lectures scheduled.</p>
      ) : (
        <ul className="divide-y">
          {sorted.map((l) => (
            <li key={l.id} className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3 px-4 py-2 text-sm">
              <span className="font-mono text-xs tabular-nums">{timeRange(l.startMinutes, l.endMinutes)}</span>
              <div className="min-w-0">
                <div className={cn("flex flex-wrap items-center gap-1.5", l.status === "CANCELLED" && "text-muted-foreground line-through")}>
                  <span className="font-mono text-xs">{l.subjectCode}</span>
                  <span className="truncate">{l.subjectName}</span>
                  <TypeTag type={l.type} />
                  {l.kind === "EXTRA" && <ExtraTag />}
                </div>
                <p className="truncate text-xs text-muted-foreground">
                  Section {l.sectionName} · {l.programLabel}
                  {showFaculty && ` · ${l.facultyName}`}
                  {l.roomLabel && ` · ${l.roomLabel}`}
                  {l.topic && ` · ${l.topic}`}
                </p>
              </div>
              <LectureStatusBadge status={l.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WeekView({ start, lectures, showFaculty }: { start: string; lectures: LectureView[]; showFaculty: boolean }) {
  const byDate = byDay(lectures);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i)).filter((d) => {
    const weekday = weekdayOf(d);
    return (weekday !== 0 && weekday !== 6) || byDate.has(d);
  });
  const slots = [...new Map(lectures.map((l) => [`${l.startMinutes}-${l.endMinutes}`, { start: l.startMinutes, end: l.endMinutes }])).values()].sort((a, b) => a.start - b.start);

  return (
    <>
      <div className="space-y-3 md:hidden">
        {days.map((d) => (
          <DayAgenda key={d} date={d} lectures={byDate.get(d) ?? []} showFaculty={showFaculty} />
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-lg border bg-card md:block">
        {slots.length === 0 ? (
          <p className="px-4 py-6 text-center text-sm text-muted-foreground">No lectures this week.</p>
        ) : (
          <table className="w-full min-w-[48rem] table-fixed border-collapse text-sm">
            <thead>
              <tr className="h-9 border-b bg-muted/40 text-left text-xs">
                <th className="w-24 px-3 font-medium">Time</th>
                {days.map((d) => (
                  <th key={d} className="border-l px-2 font-medium">
                    {WEEKDAY_LABELS[weekdayOf(d)].slice(0, 3)} <span className="text-muted-foreground">{formatShort(d)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {slots.map((slot) => (
                <tr key={slot.start} className="border-b align-top last:border-b-0">
                  <td className="px-3 py-2 font-mono text-xs tabular-nums">{formatTime(slot.start)}–{formatTime(slot.end)}</td>
                  {days.map((d) => (
                    <td key={d} className="space-y-1 border-l p-1.5">
                      {(byDate.get(d) ?? []).filter((l) => l.startMinutes === slot.start && l.endMinutes === slot.end).map((l) => (
                        <LectureChip key={l.id} lecture={l} showFaculty={showFaculty} />
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}

/** Weeks as rows and weekdays as columns; each cell counts the day's lectures and links to the Day view. */
export function SemesterView({ lectures, range, dayHref }: { lectures: LectureView[]; range: { start: string; end: string }; dayHref: (date: string) => string }) {
  const byDate = byDay(lectures);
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
                  const theory = day.filter((l) => l.type === "THEORY" && l.status !== "CANCELLED").length;
                  const practical = day.filter((l) => l.type === "PRACTICAL" && l.status !== "CANCELLED").length;
                  const cancelled = day.filter((l) => l.status === "CANCELLED").length;
                  return (
                    <td key={o} className="border-l px-2 py-1.5 text-xs">
                      {day.length === 0 || date < range.start || date > range.end ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Link href={dayHref(date)} className="flex flex-wrap items-center gap-1 hover:underline" aria-label={`${formatDay(date)}: ${theory} theory, ${practical} practical${cancelled ? `, ${cancelled} cancelled` : ""}`}>
                          {theory > 0 && <span className="font-semibold text-informational">{theory}T</span>}
                          {practical > 0 && <span className="font-semibold text-warning">{practical}P</span>}
                          {cancelled > 0 && <span className="text-destructive">{cancelled}✕</span>}
                        </Link>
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
