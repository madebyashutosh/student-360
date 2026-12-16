import { effectiveDates, toCalendarInput, type CalendarRow, type Db } from "./data";
import { findConflicts, timeToMinutes, type CalendarInput } from "./engine";
import type { CalendarInputValues } from "./schemas";
import { isoDate, toDbDate, type DateImpact } from "./shared";

const IMPACT_KINDS = new Set(["CALENDAR", "HOLIDAY", "PATTERN"]);
const MAX_LISTED = 200;

/**
 * Existing lectures of the calendar that a proposed calendar would no longer allow: outside the semester or a section's
 * dates, on a day off, or in a slot or weekly pattern that no longer applies to the section. It runs the scheduling
 * engine's own conflict check, so imports, manual edits and generation all agree on what is valid.
 *
 * Nothing is changed. SCHEDULED lectures need an explicit acknowledgement before the change may be saved; COMPLETED ones
 * are listed for information and are never moved. Faculty, section and room clashes are not part of this question.
 */
export async function computeCalendarImpact(db: Db, calendarId: string, proposed: CalendarInput, only?: { sectionId: string }): Promise<DateImpact> {
  const rows = await db.lectureSession.findMany({
    where: { calendarId, status: { in: ["SCHEDULED", "COMPLETED"] }, ...(only ? { sectionId: only.sectionId } : {}) },
    select: { id: true, status: true, type: true, date: true, slotId: true, startMinutes: true, endMinutes: true, sectionId: true, section: { select: { name: true } }, subject: { select: { code: true } } },
  });
  const impact: DateImpact = { scheduled: 0, completed: 0, sections: [], byKind: {}, lectures: [] };
  if (!rows.length) return impact;

  const byId = new Map(rows.map((r) => [r.id, r]));
  const conflicts = findConflicts(
    proposed,
    rows.map((r) => ({ plannedSessionId: r.id, type: r.type, date: isoDate(r.date), slotId: r.slotId, startMinutes: r.startMinutes, endMinutes: r.endMinutes, roomId: null, facultyId: "", sectionId: r.sectionId })),
  ).filter((c) => IMPACT_KINDS.has(c.kind) && c.plannedSessionId && byId.has(c.plannedSessionId));

  const first = new Map<string, { kind: "CALENDAR" | "HOLIDAY" | "PATTERN"; message: string }>();
  for (const c of conflicts) {
    if (!first.has(c.plannedSessionId as string)) first.set(c.plannedSessionId as string, { kind: c.kind as "CALENDAR" | "HOLIDAY" | "PATTERN", message: c.message });
  }

  const bySection = new Map<string, DateImpact["sections"][number]>();
  const listed: NonNullable<DateImpact["lectures"]> = [];
  for (const [id, why] of first) {
    const row = byId.get(id);
    if (!row) continue;
    const date = isoDate(row.date);
    const status = row.status as "SCHEDULED" | "COMPLETED";
    const entry = bySection.get(row.sectionId) ?? { sectionId: row.sectionId, sectionName: row.section.name, scheduled: 0, completed: 0, earliest: date, latest: date };
    if (status === "SCHEDULED") entry.scheduled++;
    else entry.completed++;
    if (date < entry.earliest) entry.earliest = date;
    if (date > entry.latest) entry.latest = date;
    bySection.set(row.sectionId, entry);
    impact.byKind![why.kind] = (impact.byKind![why.kind] ?? 0) + 1;
    listed.push({ lectureId: id, sectionName: row.section.name, subjectCode: row.subject.code, date, startMinutes: row.startMinutes, status, reason: why.message });
  }
  impact.sections = [...bySection.values()].sort((a, b) => a.sectionName.localeCompare(b.sectionName));
  impact.scheduled = impact.sections.reduce((n, s) => n + s.scheduled, 0);
  impact.completed = impact.sections.reduce((n, s) => n + s.completed, 0);
  impact.lectures = listed.sort((a, b) => (a.status === b.status ? a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes : a.status === "SCHEDULED" ? -1 : 1)).slice(0, MAX_LISTED);
  return impact;
}

/** The calendar as it would be after saving the given form values; sections' own weekly patterns are carried over. */
export function proposedCalendar(row: CalendarRow, input: CalendarInputValues): CalendarInput {
  const base = toCalendarInput(row);
  const idByNumber = new Map(row.slots.map((s) => [s.number, s.id]));
  const slotId = (n: number) => idByNumber.get(n) ?? `new:${n}`;
  const lectureSlots = input.slots.filter((s) => s.kind === "LECTURE");
  const defaults = { startDate: toDbDate(input.startDate), endDate: toDbDate(input.endDate) };

  const sectionWindows: NonNullable<CalendarInput["sectionWindows"]> = {};
  for (const a of row.sections) {
    const dates = effectiveDates(defaults, a);
    if (dates.custom) sectionWindows[a.sectionId] = { startDate: dates.startDate, endDate: dates.endDate };
  }
  const windows = Object.values(sectionWindows);
  const lectureIds = new Set(lectureSlots.map((s) => slotId(s.number)));
  const sectionWeekly = Object.fromEntries(Object.entries(base.sectionWeekly ?? {}).map(([sectionId, cells]) => [sectionId, cells.filter((c) => lectureIds.has(c.slotId))]));
  return {
    startDate: [input.startDate, ...windows.map((w) => w.startDate)].sort()[0],
    endDate: [input.endDate, ...windows.map((w) => w.endDate)].sort().at(-1) ?? input.endDate,
    defaultRange: { startDate: input.startDate, endDate: input.endDate },
    sectionWindows,
    workingDays: [...new Set(input.workingDays)].sort(),
    slots: lectureSlots.map((s) => ({ id: slotId(s.number), startMinutes: timeToMinutes(s.start), endMinutes: timeToMinutes(s.end) })),
    weekly: input.weekly.filter((w) => lectureIds.has(slotId(w.slotNumber))).map((w) => ({ weekday: w.weekday, slotId: slotId(w.slotNumber), pattern: w.pattern })),
    sectionWeekly,
    holidays: input.holidays.map((h) => ({ name: h.name, startDate: h.startDate, endDate: h.endDate, kind: h.kind, followsWeekday: h.followsWeekday ?? null })),
  };
}
