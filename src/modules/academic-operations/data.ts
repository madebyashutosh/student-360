import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { BusyInterval, CalendarInput } from "./engine";
import { isoDate, type LectureStatusValue, type LectureView } from "./shared";
import { programYear } from "@/modules/institution/shared";

export type Db = Prisma.TransactionClient | typeof prisma;

export const LIVE_STATUSES = ["SCHEDULED", "COMPLETED"] as const;

/** Serialises every schedule write so faculty / room / section checks cannot race across calendars. */
export async function lockSchedule(tx: Prisma.TransactionClient): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('academic-operations:schedule'))`;
}

type CalendarRow = Prisma.SemesterCalendarGetPayload<{ include: { slots: true; weekly: true; holidays: true; sections: true } }>;

/** A section's effective dates: each side falls back to the calendar default when not overridden. */
export function effectiveDates(
  defaults: { startDate: Date; endDate: Date },
  override?: { startDateOverride: Date | null; endDateOverride: Date | null } | null,
): { startDate: string; endDate: string; custom: boolean } {
  const start = override?.startDateOverride ?? null;
  const end = override?.endDateOverride ?? null;
  return { startDate: isoDate(start ?? defaults.startDate), endDate: isoDate(end ?? defaults.endDate), custom: !!start || !!end };
}

export async function loadCalendarRow(db: Db, id: string): Promise<CalendarRow> {
  const row = await db.semesterCalendar.findUnique({
    where: { id },
    include: { slots: { orderBy: { number: "asc" } }, weekly: true, holidays: { orderBy: { startDate: "asc" } }, sections: true },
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
  return {
    startDate: [defaultRange.startDate, ...windows.map((w) => w.startDate)].sort()[0],
    endDate: [defaultRange.endDate, ...windows.map((w) => w.endDate)].sort().at(-1) ?? defaultRange.endDate,
    defaultRange,
    sectionWindows,
    workingDays: row.workingDays,
    slots: lectureSlots.map((s) => ({ id: s.id, startMinutes: s.startMinutes, endMinutes: s.endMinutes })),
    weekly: row.weekly.filter((w) => ids.has(w.slotId)).map((w) => ({ weekday: w.weekday, slotId: w.slotId, pattern: w.pattern })),
    holidays: row.holidays.map((h) => ({ name: h.name, startDate: isoDate(h.startDate), endDate: isoDate(h.endDate) })),
  };
}

/** Live bookings (any calendar) in a date window, as engine busy intervals. */
export async function loadBusy(db: Db, range: { start: string; end: string }, excludeIds: string[] = []): Promise<BusyInterval[]> {
  const rows = await db.lectureSession.findMany({
    where: {
      status: { in: [...LIVE_STATUSES] },
      date: { gte: new Date(`${range.start}T00:00:00Z`), lte: new Date(`${range.end}T00:00:00Z`) },
      ...(excludeIds.length ? { id: { notIn: excludeIds } } : {}),
    },
    select: { date: true, startMinutes: true, endMinutes: true, facultyId: true, sectionId: true, roomId: true },
  });
  return rows.map((r) => ({ date: isoDate(r.date), startMinutes: r.startMinutes, endMinutes: r.endMinutes, facultyId: r.facultyId, sectionId: r.sectionId, roomId: r.roomId }));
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

export const LECTURE_INCLUDE = lectureInclude;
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

export async function loadLectureViews(db: Db, where: Prisma.LectureSessionWhereInput, take = 2000): Promise<LectureView[]> {
  const rows = await db.lectureSession.findMany({
    where,
    include: lectureInclude,
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
    take,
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
