import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { withStudentIdentity } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import type { AuditAction } from "@/modules/audit/shared";
import { findConflicts, type Conflict, type LectureTypeValue } from "./engine";
import { emitScheduleEvent, type ScheduleEventType } from "./events";
import { loadBusy, loadCalendarRow, loadLectureView, neighbours, toCalendarInput, type Db } from "./data";
import { auditActor, authorizeSchedule } from "./scope";
import { timeRange, todayIso, type LectureView } from "./shared";

/**
 * The one place a booking is validated. Rescheduling, restoring, adding required and extra classes and editing a draft all
 * use it, so every path applies the same calendar, pattern, room, faculty and section rules.
 */

type Calendar = Awaited<ReturnType<typeof loadCalendarRow>>;

export interface Booking {
  /** The lecture being moved, excluded from the existing bookings. */
  id?: string;
  type: LectureTypeValue;
  date: string;
  slotId: string;
  roomId: string | null;
  facultyId: string;
  sectionId: string;
}

export interface PlacementCheck {
  times: { startMinutes: number; endMinutes: number } | null;
  /** Problems with the request itself (unknown slot, a date in the past, an unusable room). */
  errors: string[];
  /** Clashes with the calendar, other bookings or faculty unavailability. */
  conflicts: Conflict[];
}

/** A room must be active and either shared or owned by the department. Returns the problem, or null. */
export async function roomIssue(db: Db, departmentId: string, roomId: string | null): Promise<string | null> {
  if (!roomId) return null;
  const room = await db.academicRoom.findUnique({ where: { id: roomId }, select: { isActive: true, departmentId: true } });
  if (!room?.isActive) return "The selected room is not available";
  if (room.departmentId && room.departmentId !== departmentId) return "The selected room belongs to another department";
  return null;
}

/** Dry-runs a booking; nothing is written. `allowPast` is for putting a lecture back where it already was. */
export async function checkPlacement(db: Db, calendar: Calendar, booking: Booking, opts: { allowPast?: boolean; extraBusy?: Parameters<typeof findConflicts>[2] } = {}): Promise<PlacementCheck> {
  const slot = calendar.slots.find((s) => s.id === booking.slotId);
  if (!slot || slot.kind !== "LECTURE") return { times: null, errors: ["Select a lecture slot of this semester calendar"], conflicts: [] };
  const errors: string[] = [];
  if (!opts.allowPast && booking.date < todayIso()) errors.push("Lectures cannot be scheduled in the past");
  const room = await roomIssue(db, calendar.departmentId, booking.roomId);
  if (room) errors.push(room);
  const input = toCalendarInput(calendar);
  const busy = [...(await loadBusy(db, { start: input.startDate, end: input.endDate }, booking.id ? [booking.id] : [])), ...(opts.extraBusy ?? [])];
  const conflicts = findConflicts(
    input,
    [{ plannedSessionId: booking.id ?? "new", type: booking.type, date: booking.date, slotId: booking.slotId, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes, roomId: booking.roomId, facultyId: booking.facultyId, sectionId: booking.sectionId }],
    busy,
  );
  return { times: { startMinutes: slot.startMinutes, endMinutes: slot.endMinutes }, errors, conflicts };
}

/** Like `checkPlacement`, but throws: a validation error for a bad request, a conflict for a clash. */
export async function validateSlot(db: Db, calendar: Calendar, booking: Booking, opts: { allowPast?: boolean } = {}): Promise<{ startMinutes: number; endMinutes: number }> {
  const check = await checkPlacement(db, calendar, booking, opts);
  if (check.errors.length) throw AppError.validation(check.errors[0]);
  if (check.conflicts.length) throw new AppError("CONFLICT", check.conflicts[0].message, check.conflicts);
  if (!check.times) throw AppError.validation("Select a lecture slot of this semester calendar");
  return check.times;
}

// Topic order -----------------------------------------------------------------------------------

export interface Position {
  date: string;
  startMinutes: number;
  endMinutes: number;
}

const orderKey = (d: string, m: number) => `${d}|${String(m).padStart(5, "0")}`;

/** A required lecture must stay between its neighbours in the plan, so topic order survives every move. */
export function orderIssue(after: Position | null, before: Position | null, date: string, times: { startMinutes: number; endMinutes: number }): string | null {
  if (after && orderKey(date, times.startMinutes) < orderKey(after.date, after.endMinutes)) return `This would place the topic before the previous topic (${after.date}). Reschedule the earlier topic first.`;
  if (before && orderKey(date, times.endMinutes) > orderKey(before.date, before.startMinutes)) return `This would place the topic after the next topic (${before.date}). Reschedule the later topic first.`;
  return null;
}

type OrderSubject = { kind: string; plannedSessionId: string | null; planId: string | null };

export async function topicOrderIssue(db: Db, current: OrderSubject, lectureId: string | undefined, date: string, times: { startMinutes: number; endMinutes: number }): Promise<string | null> {
  if (current.kind !== "BASELINE" || !current.plannedSessionId || !current.planId) return null;
  const { after, before } = await neighbours(db, current.plannedSessionId, current.planId, lectureId);
  return orderIssue(after, before, date, times);
}

export async function assertTopicOrder(db: Db, current: OrderSubject, lectureId: string | undefined, date: string, times: { startMinutes: number; endMinutes: number }): Promise<void> {
  const issue = await topicOrderIssue(db, current, lectureId, date, times);
  if (issue) throw AppError.conflict(issue);
}

// Lecture context and authorization -----------------------------------------------------------------

export interface LectureContext {
  lecture: LectureView;
  calendarId: string;
}

export async function loadContext(db: Db, id: string): Promise<LectureContext> {
  const lecture = await loadLectureView(db, id);
  const row = await db.lectureSession.findUniqueOrThrow({ where: { id }, select: { calendarId: true } });
  return { lecture, calendarId: row.calendarId };
}

/** Coordinators and administrators manage any lecture in scope; faculty may act only on their own. */
export async function authorizeLectureActor(actor: Actor, lecture: Pick<LectureView, "departmentId" | "facultyId">, action: "EDIT" | "APPROVE"): Promise<void> {
  if (can(withStudentIdentity(actor), "schedule:write", { departmentId: lecture.departmentId })) {
    await authorizeSchedule(actor, action, "schedule:write", { departmentId: lecture.departmentId });
    return;
  }
  if (lecture.facultyId !== actor.userId) throw AppError.forbidden("You can only update your own lectures");
  await authorizeSchedule(actor, "EDIT", "schedule:complete", { departmentId: lecture.departmentId });
}

export const isManager = (actor: Actor, departmentId: string): boolean => can(withStudentIdentity(actor), "schedule:write", { departmentId });

/** Resolves true when the callback authorizes without throwing. Used to report which actions a user may take. */
export async function permitted(check: () => Promise<void>): Promise<boolean> {
  try {
    await check();
    return true;
  } catch (error) {
    if (error instanceof AppError && (error.code === "FORBIDDEN" || error.code === "UNAUTHENTICATED")) return false;
    throw error;
  }
}

// Audit and events ------------------------------------------------------------------------------------

type Described = Pick<LectureView, "subjectCode" | "sectionName" | "date" | "startMinutes" | "endMinutes">;

export const describe = (l: Described) => `${l.subjectCode} (${l.sectionName}) on ${l.date} ${timeRange(l.startMinutes, l.endMinutes)}`;

export async function audit(tx: Prisma.TransactionClient, actor: Actor, action: AuditAction, lecture: Described & { id: string }, summary: string, changes?: Record<string, unknown>) {
  await recordAudit(tx, { actor: auditActor(actor), action, targetType: "SCHEDULE", targetId: lecture.id, targetLabel: describe(lecture), summary, changes });
}

export function emit(type: ScheduleEventType, lectures: Pick<LectureView, "id" | "facultyId" | "sectionId">[], summary: string, extraFaculty: string[] = []): void {
  emitScheduleEvent({
    type,
    lectureIds: lectures.map((l) => l.id),
    facultyIds: [...new Set([...lectures.map((l) => l.facultyId), ...extraFaculty])],
    sectionIds: [...new Set(lectures.map((l) => l.sectionId))],
    summary,
  });
}
