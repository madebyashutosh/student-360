import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { addDays, weekdayOf, type BusyInterval, type CalendarInput } from "./engine";
import { isoDate, type LectureStatusValue, type LectureView } from "./shared";
import { programYear } from "@/modules/institution/shared";

export type Db = Prisma.TransactionClient | typeof prisma;

export const LIVE_STATUSES = ["SCHEDULED", "COMPLETED"] as const;

/** Serialises every schedule write so faculty / room / section checks cannot race across calendars. */
export async function lockSchedule(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academic-operations:schedule'))`;
}

export type CalendarRow = Prisma.SemesterCalendarGetPayload<{ include: { slots: true; weekly: true; holidays: true; sections: true; sectionWeekly: true } }>;

/** A section's effective dates: each side falls back to the calendar default when not overridden. */
export function effectiveDates(
  defaults: { startDate: Date; endDate: Date },
  override?: { startDateOverride: Date | null; endDateOverride: Date | null } | null,
): { startDate: string; endDate: string; custom: boolean } {
  const start = override?.startDateOverride ?? null;
  const end = override?.endDateOverride ?? null;
  return { startDate: isoDate(start ?? defaults.startDate), endDate: isoDate(end ?? defaults.endDate), custom: !!start || !!end };
}

/** A locked calendar is frozen for coordinators; only an administrator may still change it. Enforced on every write. */
export function assertCalendarEditable(actor: Actor, status: string): void {
  if (status === "LOCKED" && !actor.roles.includes("ADMINISTRATOR")) throw AppError.forbidden("This calendar is locked. Only an administrator can change it.");
}

/** Timetables are generated and published only from calendars that are no longer drafts. */
export function assertCalendarUsable(status: string): void {
  if (status === "DRAFT") throw AppError.conflict("This calendar is still a draft. Set it to Active before generating or publishing a timetable.");
}

export async function loadCalendarRow(db: Db, id: string): Promise<CalendarRow> {
  const row = await db.semesterCalendar.findUnique({
    where: { id },
    include: { slots: { orderBy: { number: "asc" } }, weekly: true, holidays: { orderBy: { startDate: "asc" } }, sections: true, sectionWeekly: true },
  });
  if (!row) throw AppError.notFound("Semester calendar not found");
  return row;
}

/**
 * Engine input for a calendar; only lecture slots take part in scheduling. The outer date bounds cover the
 * defaults and every section override; sections are confined to their own effective dates by the engine.
 */
export function toCalendarInput(row: CalendarRow): CalendarInput {
  const lectureSlots = row.slots.filter((s) => s.kind === "LECTURE");
  const ids = new Set(lectureSlots.map((s) => s.id));
  const defaultRange = { startDate: isoDate(row.startDate), endDate: isoDate(row.endDate) };
  const sectionWindows: Record<string, { startDate: string; endDate: string }> = {};
  for (const a of row.sections) {
    const { startDate, endDate, custom } = effectiveDates(row, a);
    if (custom) sectionWindows[a.sectionId] = { startDate, endDate };
  }
  const windows = Object.values(sectionWindows);
  // A CUSTOM section uses only its own cells (none at all means it has no lectures); INHERIT sections follow the default.
  const sectionWeekly: Record<string, { weekday: number; slotId: string; pattern: "ANY" | "THEORY" | "PRACTICAL" }[]> = {};
  for (const a of row.sections) {
    if (a.weeklyMode === "CUSTOM") {
      sectionWeekly[a.sectionId] = row.sectionWeekly.filter((w) => w.sectionId === a.sectionId && ids.has(w.slotId)).map((w) => ({ weekday: w.weekday, slotId: w.slotId, pattern: w.pattern }));
    }
  }
  return {
    startDate: [defaultRange.startDate, ...windows.map((w) => w.startDate)].sort()[0],
    endDate: [defaultRange.endDate, ...windows.map((w) => w.endDate)].sort().at(-1) ?? defaultRange.endDate,
    defaultRange,
    sectionWindows,
    workingDays: row.workingDays,
    slots: lectureSlots.map((s) => ({ id: s.id, startMinutes: s.startMinutes, endMinutes: s.endMinutes })),
    weekly: row.weekly.filter((w) => ids.has(w.slotId)).map((w) => ({ weekday: w.weekday, slotId: w.slotId, pattern: w.pattern })),
    sectionWeekly,
    holidays: row.holidays.map((h) => ({ name: h.name, startDate: isoDate(h.startDate), endDate: isoDate(h.endDate), kind: h.kind, followsWeekday: h.followsWeekday })),
  };
}

/**
 * Everything that makes a faculty member, section or room unavailable in a date window, as engine busy intervals: live
 * lectures of any calendar, plus the faculty unavailability periods (faculty are available unless one says otherwise).
 * Both go through the same `BusyIndex`, so generation, rescheduling, reassignment and publishing treat them alike.
 */
export async function loadBusy(db: Db, range: { start: string; end: string }, excludeIds: string[] = [], only?: { facultyIds: string[]; sectionIds: string[] }): Promise<BusyInterval[]> {
  const [rows, unavailable] = await Promise.all([
    db.lectureSession.findMany({
      where: {
        status: { in: [...LIVE_STATUSES] },
        date: { gte: new Date(`${range.start}T00:00:00Z`), lte: new Date(`${range.end}T00:00:00Z`) },
        ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
        ...(only ? { OR: [{ facultyId: { in: only.facultyIds } }, { sectionId: { in: only.sectionIds } }] } : {}),
      },
      select: { date: true, startMinutes: true, endMinutes: true, facultyId: true, sectionId: true, roomId: true },
    }),
    db.facultyUnavailability.findMany({
      where: { startDate: { lte: new Date(`${range.end}T00:00:00Z`) }, endDate: { gte: new Date(`${range.start}T00:00:00Z`) }, ...(only ? { facultyId: { in: only.facultyIds } } : {}) },
      select: { facultyId: true, startDate: true, endDate: true, weekday: true, startMinutes: true, endMinutes: true },
    }),
  ]);
  const busy: BusyInterval[] = rows.map((r) => ({ date: isoDate(r.date), startMinutes: r.startMinutes, endMinutes: r.endMinutes, facultyId: r.facultyId, sectionId: r.sectionId, roomId: r.roomId }));
  for (const u of unavailable) {
    const from = isoDate(u.startDate) > range.start ? isoDate(u.startDate) : range.start;
    const to = isoDate(u.endDate) < range.end ? isoDate(u.endDate) : range.end;
    for (let date = from; date <= to; date = addDays(date, 1)) {
      if (u.weekday !== null && weekdayOf(date) !== u.weekday) continue;
      busy.push({ date, startMinutes: u.startMinutes ?? 0, endMinutes: u.endMinutes ?? 24 * 60, facultyId: u.facultyId });
    }
  }
  return busy;
}

export async function userNames(db: Db, ids: (string | null | undefined)[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return new Map();
  const users = await db.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, u.name]));
}

const lectureInclude = {
  subject: { select: { code: true, name: true, departmentId: true } },
  section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } },
  plannedSession: { select: { sequence: true, topic: true } },
  room: { select: { code: true, name: true } },
} satisfies Prisma.LectureSessionInclude;

export type LectureRow = Prisma.LectureSessionGetPayload<{ include: typeof lectureInclude }>;

export function toLectureViews(rows: LectureRow[], names: Map<string, string>): LectureView[] {
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    plannedSessionId: r.plannedSessionId,
    planId: r.planId,
    subjectId: r.subjectId,
    subjectCode: r.subject.code,
    subjectName: r.subject.name,
    departmentId: r.subject.departmentId,
    programLabel: programYear(r.section.program.code, r.section.admissionYear),
    sectionId: r.sectionId,
    sectionName: r.section.name,
    semester: r.semester,
    academicYear: r.academicYear,
    facultyId: r.facultyId,
    facultyName: names.get(r.facultyId) ?? "Unknown faculty",
    type: r.type,
    topic: r.plannedSession?.topic ?? r.topic,
    sequence: r.plannedSession?.sequence ?? null,
    date: isoDate(r.date),
    slotId: r.slotId,
    startMinutes: r.startMinutes,
    endMinutes: r.endMinutes,
    roomId: r.roomId,
    roomLabel: r.room ? `${r.room.code} · ${r.room.name}` : null,
    status: r.status as LectureStatusValue,
    originalDate: isoDate(r.originalDate),
    rescheduleCount: r.rescheduleCount,
    extraReason: r.extraReason,
    issueReport: r.issueReport,
    completedAt: r.completedAt,
    actualDate: r.actualDate ? isoDate(r.actualDate) : null,
    actualTopic: r.actualTopic,
    remarks: r.remarks,
    attendanceSessionId: r.attendanceSessionId,
  }));
}

/**
 * What a student may see of a lecture. Issue reports, staff remarks, completion details and the attendance link are
 * operational notes for staff; everything a timetable needs (subject, faculty, time, room, status, extra reason,
 * reschedule markers and the topic) stays.
 */
export function toStudentView(view: LectureView): LectureView {
  return { ...view, issueReport: null, remarks: null, completedAt: null, attendanceSessionId: null };
}

export async function loadLectureViews(db: Db, where: Prisma.LectureSessionWhereInput, take?: number): Promise<LectureView[]> {
  const rows = await db.lectureSession.findMany({
    where,
    include: lectureInclude,
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
    ...(take ? { take } : {}),
  });
  const names = await userNames(db, rows.map((r) => r.facultyId));
  return toLectureViews(rows, names);
}

export async function loadLectureView(db: Db, id: string): Promise<LectureView> {
  const [view] = await loadLectureViews(db, { id }, 1);
  if (!view) throw AppError.notFound("Lecture not found");
  return view;
}

/** The latest earlier-sequence live position of a plan, used to keep topic order. */
export async function neighbours(
  db: Db,
  plannedSessionId: string,
  planId: string,
  excludeLectureId?: string,
): Promise<{ after: { date: string; startMinutes: number; endMinutes: number } | null; before: { date: string; startMinutes: number; endMinutes: number } | null }> {
  const planned = await db.plannedLectureSession.findUnique({ where: { id: plannedSessionId }, select: { sequence: true } });
  if (!planned) return { after: null, before: null };
  const live = await db.lectureSession.findMany({
    where: { planId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, ...(excludeLectureId ? { id: { not: excludeLectureId } } : {}), plannedSession: { isNot: null } },
    select: { date: true, startMinutes: true, endMinutes: true, plannedSession: { select: { sequence: true } } },
  });
  const pos = (r: (typeof live)[number]) => ({ date: isoDate(r.date), startMinutes: r.startMinutes, endMinutes: r.endMinutes });
  const earlier = live.filter((r) => (r.plannedSession?.sequence ?? 0) < planned.sequence).map(pos);
  const later = live.filter((r) => (r.plannedSession?.sequence ?? 0) > planned.sequence).map(pos);
  const key = (p: { date: string; startMinutes: number }) => `${p.date}|${String(p.startMinutes).padStart(5, "0")}`;
  const after = earlier.sort((a, b) => key(b).localeCompare(key(a)))[0] ?? null;
  const before = later.sort((a, b) => key(a).localeCompare(key(b)))[0] ?? null;
  return { after, before };
}

/** The semester calendar a plan is scheduled on: its department's calendar for the plan's year and semester. */
export async function loadPlanCalendar(db: Db, plan: { academicYear: string; semester: number; subject: { departmentId: string } }): Promise<CalendarRow> {
  const found = await db.semesterCalendar.findUnique({
    where: { departmentId_academicYear_semester: { departmentId: plan.subject.departmentId, academicYear: plan.academicYear, semester: plan.semester } },
    select: { id: true },
  });
  if (!found) throw AppError.validation("There is no semester calendar for this plan yet");
  return loadCalendarRow(db, found.id);
}

/** Rewrites 1..n sequence numbers of planned sessions in the given order. */
export async function resequence(tx: Prisma.TransactionClient, orderedIds: string[]): Promise<void> {
  for (let i = 0; i < orderedIds.length; i++) await tx.plannedLectureSession.update({ where: { id: orderedIds[i] }, data: { sequence: i + 1 } });
}

/** Inserts one planned session at a 1-based position (appended by default) and renumbers the plan. Returns its id. */
export async function insertPlannedSession(
  tx: Prisma.TransactionClient,
  planId: string,
  data: { type: "THEORY" | "PRACTICAL"; topic: string; durationMinutes?: number | null },
  position?: number,
): Promise<string> {
  const existing = await tx.plannedLectureSession.findMany({ where: { planId }, orderBy: { sequence: "asc" }, select: { id: true } });
  const at = Math.min(Math.max(position ?? existing.length + 1, 1), existing.length + 1);
  const made = await tx.plannedLectureSession.create({ data: { planId, sequence: 100000, type: data.type, topic: data.topic, durationMinutes: data.durationMinutes ?? null } });
  const ids = existing.map((e) => e.id);
  ids.splice(at - 1, 0, made.id);
  await resequence(tx, ids);
  return made.id;
}
