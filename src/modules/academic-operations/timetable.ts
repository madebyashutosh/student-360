import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { LIVE_STATUSES, loadCalendarRow, toCalendarInput } from "./data";
import { addDays, isHoliday, patternWeekday, specialDay } from "./engine";
import { listLectures, scopedPlanWhere } from "./progress";
import { authorizeSchedule, isStudentOnly } from "./scope";
import { DAY_OFF_KINDS, type HolidayKindValue, type LectureFilter, type LectureView, type SlotView } from "./shared";

export type DayKind = HolidayKindValue | "WORKING" | "NON_TEACHING_WEEKDAY" | "OUTSIDE";

export interface DayInfo {
  date: string;
  kind: DayKind;
  /** Holiday or special working day name. */
  label: string | null;
}

export interface TimetableData {
  lectures: LectureView[];
  calendar: { id: string; label: string; startDate: string; endDate: string; status: string; slots: SlotView[] } | null;
  /** What kind of day each date of the range is under the calendar (holiday, special working day, plain working day ...). */
  days: DayInfo[];
  /** Required sessions in scope that still have no live lecture: the periods of the semester that are not fully scheduled. */
  unscheduled: { sessions: number; plans: { planId: string; subjectCode: string; sectionName: string; sessions: number }[] } | null;
}

/**
 * The data behind every timetable view. Lectures come from `listLectures`, which applies the viewer's scope (a student's
 * own section, a faculty member's own classes, a department); calendar context and the unscheduled count follow the same scope.
 */
export async function getTimetable(actor: Actor, filter: LectureFilter, range: { start: string; end: string }): Promise<TimetableData> {
  const lectures = await listLectures(actor, { ...filter, from: range.start, to: range.end });
  if (!filter.calendarId || isStudentOnly(actor)) return { lectures, calendar: null, days: [], unscheduled: null };

  const row = await loadCalendarRow(prisma, filter.calendarId);
  await authorizeSchedule(actor, "VIEW", "schedule:read", { departmentId: row.departmentId });
  const input = toCalendarInput(row);
  const dept = await prisma.department.findUnique({ where: { id: row.departmentId }, select: { name: true } });

  const days: DayInfo[] = [];
  for (let date = range.start; date <= range.end; date = addDays(date, 1)) {
    const special = specialDay(input, date);
    const holiday = special ? undefined : isHoliday(input, date);
    const kind: DayKind =
      date < input.startDate || date > input.endDate ? "OUTSIDE" : special ? "SPECIAL_WORKING" : holiday ? (DAY_OFF_KINDS.find((k) => k === holiday.kind) ?? "HOLIDAY") : patternWeekday(input, date) === null ? "NON_TEACHING_WEEKDAY" : "WORKING";
    days.push({ date, kind, label: special?.name ?? holiday?.name ?? null });
  }

  const scope = await scopedPlanWhere(actor, { ...filter, calendarId: undefined });
  const plans = scope
    ? await prisma.subjectLecturePlan.findMany({
        where: { AND: [scope, { academicYear: row.academicYear, semester: row.semester, subject: { departmentId: row.departmentId } }] },
        select: { id: true, subject: { select: { code: true } }, section: { select: { name: true } }, sessions: { select: { lectures: { where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] } }, select: { id: true }, take: 1 } } } },
      })
    : [];
  const open = plans
    .map((p) => ({ planId: p.id, subjectCode: p.subject.code, sectionName: p.section.name, sessions: p.sessions.filter((s) => s.lectures.length === 0).length }))
    .filter((p) => p.sessions > 0)
    .sort((a, b) => b.sessions - a.sessions);

  return {
    lectures,
    calendar: {
      id: row.id,
      label: `${dept?.name ?? ""} · ${row.academicYear} · Sem ${row.semester}`,
      startDate: input.startDate,
      endDate: input.endDate,
      status: row.status,
      slots: row.slots.map((s) => ({ id: s.id, number: s.number, label: s.label, kind: s.kind, startMinutes: s.startMinutes, endMinutes: s.endMinutes })).sort((a, b) => a.startMinutes - b.startMinutes),
    },
    days,
    unscheduled: { sessions: open.reduce((n, p) => n + p.sessions, 0), plans: open.slice(0, 20) },
  };
}
