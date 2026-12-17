import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { CalendarInputValues, RoomInput } from "./schemas";
import { timeToMinutes } from "./engine";
import { isoDate, toDbDate, type CalendarStatusValue, type CalendarSummary, type CalendarView, type RoomView } from "./shared";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, departmentScope } from "./scope";
import { assertCalendarEditable, effectiveDates, loadCalendarRow, lockSchedule } from "./data";
import { computeCalendarImpact, proposedCalendar } from "./calendar-impact";
import { addSectionsToCalendar, impactError, validateRange } from "./sections";

const toRoomView = (r: { id: string; code: string; name: string; kind: RoomView["kind"]; departmentId: string | null; isActive: boolean }): RoomView => ({
  id: r.id,
  code: r.code,
  name: r.name,
  kind: r.kind,
  departmentId: r.departmentId,
  isActive: r.isActive,
});

// Rooms ---------------------------------------------------------------------------------------

export async function listRooms(actor: Actor): Promise<RoomView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const scope = departmentScope(actor, "schedule:read");
  const rows = await prisma.academicRoom.findMany({
    where: scope ? { OR: [{ departmentId: null }, { departmentId: { in: scope } }] } : {},
    orderBy: { code: "asc" },
  });
  return rows.map(toRoomView);
}

export async function saveRoom(actor: Actor, input: RoomInput, id?: string): Promise<RoomView> {
  if (input.departmentId) await authorizeDepartmentWrite(actor, id ? "EDIT" : "CREATE", input.departmentId);
  else await authorizeSchedule(actor, id ? "EDIT" : "CREATE", "schedule:write");
  // Rooms shared by every department are an institution-wide resource.
  if (!input.departmentId && departmentScope(actor, "schedule:write")) throw AppError.forbidden("Only an administrator can manage shared rooms");
  const data = { code: input.code, name: input.name, kind: input.kind, departmentId: input.departmentId ?? null, isActive: input.isActive };
  try {
    return await prisma.$transaction(async (tx) => {
      if (id) {
        const existing = await tx.academicRoom.findUnique({ where: { id } });
        if (!existing) throw AppError.notFound("Room not found");
        if (existing.departmentId) await authorizeDepartmentWrite(actor, "EDIT", existing.departmentId);
        else if (departmentScope(actor, "schedule:write")) throw AppError.forbidden("Only an administrator can manage shared rooms");
      }
      const room = id ? await tx.academicRoom.update({ where: { id }, data }) : await tx.academicRoom.create({ data });
      await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_ROOM_SAVED", targetType: "SCHEDULE", targetId: room.id, targetLabel: room.code, summary: `${id ? "Updated" : "Created"} room ${room.code}` });
      return toRoomView(room);
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && (error as { code?: string }).code === "P2002") throw AppError.conflict("A room with this code already exists");
    throw error;
  }
}

// Calendars -----------------------------------------------------------------------------------

export async function listCalendars(actor: Actor): Promise<CalendarSummary[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const scope = departmentScope(actor, "schedule:read");
  const rows = await prisma.semesterCalendar.findMany({
    where: scope ? { departmentId: { in: scope } } : {},
    include: { department: { select: { name: true } }, _count: { select: { sessions: true } } },
    orderBy: [{ academicYear: "desc" }, { semester: "desc" }],
    take: 200,
  });
  return rows.map((r) => ({
    id: r.id,
    departmentId: r.departmentId,
    departmentName: r.department.name,
    academicYear: r.academicYear,
    semester: r.semester,
    startDate: isoDate(r.startDate),
    endDate: isoDate(r.endDate),
    status: r.status,
    scheduledLectures: r._count.sessions,
  }));
}

/** Lecture slots whose length differs from the calendar's lecture duration. A warning only: existing calendars stay valid. */
export function slotWarnings(slots: { number: number; kind: string; startMinutes: number; endMinutes: number }[], lectureMinutes: number): string[] {
  return slots
    .filter((s) => s.kind === "LECTURE" && s.endMinutes - s.startMinutes !== lectureMinutes)
    .map((s) => `Slot ${s.number} is ${s.endMinutes - s.startMinutes} minutes long, but the lecture duration is ${lectureMinutes} minutes.`);
}

export async function getCalendar(actor: Actor, id: string): Promise<CalendarView> {
  const row = await loadCalendarRow(prisma, id);
  await authorizeSchedule(actor, "VIEW", "schedule:read", { departmentId: row.departmentId });
  const dept = await prisma.department.findUnique({ where: { id: row.departmentId }, select: { name: true } });
  const slotNumber = new Map(row.slots.map((s) => [s.id, s.number]));
  return {
    id: row.id,
    departmentId: row.departmentId,
    departmentName: dept?.name ?? "",
    academicYear: row.academicYear,
    semester: row.semester,
    startDate: isoDate(row.startDate),
    endDate: isoDate(row.endDate),
    workingDays: row.workingDays,
    lectureMinutes: row.lectureMinutes,
    status: row.status,
    warnings: slotWarnings(row.slots, row.lectureMinutes),
    slots: row.slots.map((s) => ({ id: s.id, number: s.number, label: s.label, kind: s.kind, startMinutes: s.startMinutes, endMinutes: s.endMinutes })),
    weekly: row.weekly.map((w) => ({ weekday: w.weekday, slotId: w.slotId, slotNumber: slotNumber.get(w.slotId) ?? 0, pattern: w.pattern })),
    holidays: row.holidays.map((h) => ({ id: h.id, name: h.name, kind: h.kind, startDate: isoDate(h.startDate), endDate: isoDate(h.endDate), followsWeekday: h.followsWeekday })),
  };
}

/** Creates or replaces the calendar for a department, academic year and semester. Slots in use are protected. */
export async function saveCalendar(actor: Actor, input: CalendarInputValues): Promise<CalendarView> {
  await authorizeDepartmentWrite(actor, "EDIT", input.departmentId);
  const department = await prisma.department.findUnique({ where: { id: input.departmentId }, select: { id: true, isActive: true } });
  if (!department?.isActive) throw AppError.validation("Select an active department");
  const semester = await prisma.semester.findFirst({ where: { departmentId: input.departmentId, number: input.semester, isActive: true }, select: { id: true } });
  if (!semester) throw AppError.validation(`Semester ${input.semester} is not configured for this department. Define it under Institutional Structure → Academic Periods`);

  const id = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const existing = await tx.semesterCalendar.findUnique({
      where: { departmentId_academicYear_semester: { departmentId: input.departmentId, academicYear: input.academicYear, semester: input.semester } },
      include: { slots: true },
    });
    const data = {
      startDate: toDbDate(input.startDate),
      endDate: toDbDate(input.endDate),
      workingDays: [...new Set(input.workingDays)].sort(),
      lectureMinutes: input.lectureMinutes,
    };

    // Everything that can refuse the save is decided before the first write, so a refusal changes nothing.
    if (existing) {
      const row = await loadCalendarRow(tx, existing.id);
      assertCalendarEditable(actor, row.status);
      // Sections that override a date keep it; the rest inherit the new defaults and must still fit their lectures.
      const names = new Map((await tx.section.findMany({ where: { id: { in: row.sections.map((a) => a.sectionId) } }, select: { id: true, name: true } })).map((x) => [x.id, x.name]));
      for (const a of row.sections) {
        const dates = effectiveDates(data, a);
        validateRange(dates.startDate, dates.endDate, `Section ${names.get(a.sectionId) ?? ""}`.trim());
      }
      const keepNumbers = new Set(input.slots.map((s) => s.number));
      for (const slot of existing.slots) {
        const next = input.slots.find((s) => s.number === slot.number);
        const keepsLecture = next?.kind === "LECTURE";
        if (keepsLecture) continue;
        const sectionCells = await tx.sectionWeeklySlot.count({ where: { slotId: slot.id } });
        if (sectionCells > 0) {
          throw AppError.conflict(`Slot ${slot.number} is used by section weekly calendars and cannot be ${keepNumbers.has(slot.number) ? "turned into a break" : "removed"}. Change those sections first.`);
        }
      }
      const impact = await computeCalendarImpact(tx, existing.id, proposedCalendar(row, input));
      if (impact.scheduled > 0 && !input.acknowledgeImpact) throw impactError(impact);
    }

    const calendar = existing
      ? await tx.semesterCalendar.update({ where: { id: existing.id }, data: { ...data, updatedById: actor.userId } })
      : await tx.semesterCalendar.create({
          data: { ...data, departmentId: input.departmentId, academicYear: input.academicYear, semester: input.semester, createdById: actor.userId },
        });
    await addSectionsToCalendar(tx, actor, calendar, input.sectionIds);

    const inUse = new Map<string, number>();
    if (existing) {
      const grouped = await tx.lectureSession.groupBy({ by: ["slotId"], where: { calendarId: existing.id }, _count: true });
      for (const g of grouped) inUse.set(g.slotId, g._count);
    }
    const existingByNumber = new Map((existing?.slots ?? []).map((s) => [s.number, s]));
    const keep = new Set(input.slots.map((s) => s.number));
    for (const slot of existing?.slots ?? []) {
      if (!keep.has(slot.number)) {
        if (inUse.has(slot.id)) throw AppError.conflict(`Slot ${slot.number} is used by scheduled lectures and cannot be removed`);
        await tx.academicTimeSlot.delete({ where: { id: slot.id } });
      }
    }
    for (const slot of input.slots) {
      const start = timeToMinutes(slot.start);
      const end = timeToMinutes(slot.end);
      const current = existingByNumber.get(slot.number);
      if (current) {
        const changed = current.startMinutes !== start || current.endMinutes !== end || current.kind !== slot.kind;
        if (changed && inUse.has(current.id)) throw AppError.conflict(`Slot ${slot.number} is used by scheduled lectures; its times cannot change`);
        await tx.academicTimeSlot.update({ where: { id: current.id }, data: { label: slot.label ?? null, kind: slot.kind, startMinutes: start, endMinutes: end } });
      } else {
        await tx.academicTimeSlot.create({ data: { calendarId: calendar.id, number: slot.number, label: slot.label ?? null, kind: slot.kind, startMinutes: start, endMinutes: end } });
      }
    }

    const slots = await tx.academicTimeSlot.findMany({ where: { calendarId: calendar.id } });
    const idByNumber = new Map(slots.map((s) => [s.number, s.id]));
    await tx.semesterWeeklySchedule.deleteMany({ where: { calendarId: calendar.id } });
    await tx.semesterWeeklySchedule.createMany({
      data: input.weekly.map((w) => ({ calendarId: calendar.id, weekday: w.weekday, slotId: idByNumber.get(w.slotNumber) ?? "", pattern: w.pattern })),
    });
    await tx.academicHoliday.deleteMany({ where: { calendarId: calendar.id } });
    await tx.academicHoliday.createMany({
      data: input.holidays.map((h) => ({ calendarId: calendar.id, name: h.name, kind: h.kind, startDate: toDbDate(h.startDate), endDate: toDbDate(h.endDate), followsWeekday: h.kind === "SPECIAL_WORKING" ? (h.followsWeekday ?? null) : null })),
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_CALENDAR_SAVED",
      targetType: "SCHEDULE",
      targetId: calendar.id,
      targetLabel: `${input.academicYear} · Semester ${input.semester}`,
      summary: `${existing ? "Updated" : "Created"} the semester calendar for ${input.academicYear}, semester ${input.semester}`,
      changes: { departmentId: input.departmentId, startDate: input.startDate, endDate: input.endDate, workingDays: input.workingDays, slots: input.slots.length, holidays: input.holidays.length } satisfies Prisma.InputJsonObject,
    });
    return calendar.id;
  });
  return getCalendar(actor, id);
}

/** Moves a calendar between DRAFT, ACTIVE and LOCKED. Only an administrator may take a calendar out of LOCKED. */
export async function setCalendarStatus(actor: Actor, id: string, status: CalendarStatusValue): Promise<CalendarView> {
  const head = await prisma.semesterCalendar.findUnique({ where: { id }, select: { departmentId: true } });
  if (!head) throw AppError.notFound("Semester calendar not found");
  await authorizeDepartmentWrite(actor, "EDIT", head.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.semesterCalendar.findUniqueOrThrow({ where: { id }, select: { status: true, academicYear: true, semester: true } });
    if (current.status === status) throw AppError.validation(`The calendar is already ${status.toLowerCase()}`);
    assertCalendarEditable(actor, current.status);
    await tx.semesterCalendar.update({ where: { id }, data: { status, updatedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_CALENDAR_STATUS_CHANGED",
      targetType: "SCHEDULE",
      targetId: id,
      targetLabel: `${current.academicYear} · Semester ${current.semester}`,
      summary: `Changed the calendar status from ${current.status.toLowerCase()} to ${status.toLowerCase()}`,
      changes: { departmentId: head.departmentId, from: current.status, to: status },
    });
  });
  return getCalendar(actor, id);
}
