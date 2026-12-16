import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { lockSchedule, userNames } from "./data";
import { minutesToTime, timeToMinutes, weekdayOf } from "./engine";
import type { FacultyUnavailabilityInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, departmentScope, isFacultyOnly, isStudentOnly } from "./scope";
import { isoDate, toDbDate, type FacultyUnavailabilityView } from "./shared";

type Row = { id: string; facultyId: string; startDate: Date; endDate: Date; weekday: number | null; startMinutes: number | null; endMinutes: number | null; reason: string; createdAt: Date };

const toView = (r: Row, names: Map<string, string>): FacultyUnavailabilityView => ({
  id: r.id,
  facultyId: r.facultyId,
  facultyName: names.get(r.facultyId) ?? "Unknown faculty",
  startDate: isoDate(r.startDate),
  endDate: isoDate(r.endDate),
  weekday: r.weekday,
  start: r.startMinutes === null ? null : minutesToTime(r.startMinutes),
  end: r.endMinutes === null ? null : minutesToTime(r.endMinutes),
  reason: r.reason,
  createdAt: r.createdAt,
});

/** Unavailability periods in the viewer's scope. Faculty see their own; students see none. */
export async function listFacultyUnavailability(actor: Actor, filter: { facultyId?: string; from?: string; to?: string } = {}): Promise<FacultyUnavailabilityView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  if (isStudentOnly(actor)) return [];
  const scope = departmentScope(actor, "schedule:read");
  const rows = await prisma.facultyUnavailability.findMany({
    where: {
      ...(isFacultyOnly(actor) ? { facultyId: actor.userId } : filter.facultyId ? { facultyId: filter.facultyId } : {}),
      ...(scope ? { departmentId: { in: scope } } : {}),
      ...(filter.from ? { endDate: { gte: toDbDate(filter.from) } } : {}),
      ...(filter.to ? { startDate: { lte: toDbDate(filter.to) } } : {}),
    },
    orderBy: [{ startDate: "asc" }, { createdAt: "asc" }],
    take: 500,
  });
  return withNames(rows);
}

async function withNames(rows: Row[]): Promise<FacultyUnavailabilityView[]> {
  const names = await userNames(prisma, rows.map((r) => r.facultyId));
  return rows.map((r) => toView(r, names));
}

/** The faculty member's department decides who may manage their availability. */
async function facultyDepartment(facultyId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: facultyId }, select: { roles: { select: { role: true } }, profile: { select: { departmentId: true } } } });
  if (!user?.roles.some((r) => r.role === "FACULTY")) throw AppError.validation("Select a faculty member");
  return user.profile?.departmentId ?? null;
}

async function authorizeFor(actor: Actor, action: "CREATE" | "EDIT", departmentId: string | null): Promise<void> {
  if (departmentId) return authorizeDepartmentWrite(actor, action, departmentId);
  // A faculty member without a department can only be managed institution-wide.
  await authorizeSchedule(actor, action, "schedule:write");
  if (departmentScope(actor, "schedule:write")) throw AppError.forbidden("Only an administrator can change the availability of faculty without a department");
}

/** Scheduled lectures of the faculty member that fall inside the period. They are reported, never moved or cancelled. */
async function affectedLectures(input: FacultyUnavailabilityInput): Promise<{ id: string; date: string; startMinutes: number }[]> {
  const lectures = await prisma.lectureSession.findMany({
    where: { facultyId: input.facultyId, status: "SCHEDULED", date: { gte: toDbDate(input.startDate), lte: toDbDate(input.endDate) } },
    select: { id: true, date: true, startMinutes: true, endMinutes: true },
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
  });
  const from = input.start ? timeToMinutes(input.start) : 0;
  const to = input.end ? timeToMinutes(input.end) : 24 * 60;
  return lectures
    .filter((l) => (input.weekday === null || input.weekday === undefined || weekdayOf(isoDate(l.date)) === input.weekday) && l.startMinutes < to && from < l.endMinutes)
    .map((l) => ({ id: l.id, date: isoDate(l.date), startMinutes: l.startMinutes }));
}

export async function saveFacultyUnavailability(actor: Actor, input: FacultyUnavailabilityInput, id?: string): Promise<{ record: FacultyUnavailabilityView; affected: { id: string; date: string; startMinutes: number }[] }> {
  const departmentId = await facultyDepartment(input.facultyId);
  await authorizeFor(actor, id ? "EDIT" : "CREATE", departmentId);
  const data = {
    facultyId: input.facultyId,
    departmentId,
    startDate: toDbDate(input.startDate),
    endDate: toDbDate(input.endDate),
    weekday: input.weekday ?? null,
    startMinutes: input.start ? timeToMinutes(input.start) : null,
    endMinutes: input.end ? timeToMinutes(input.end) : null,
    reason: input.reason,
  };
  const row = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    if (id) {
      const existing = await tx.facultyUnavailability.findUnique({ where: { id } });
      if (!existing) throw AppError.notFound("Unavailability not found");
      await authorizeFor(actor, "EDIT", existing.departmentId);
    }
    const saved = id ? await tx.facultyUnavailability.update({ where: { id }, data }) : await tx.facultyUnavailability.create({ data: { ...data, createdById: actor.userId } });
    const names = await userNames(tx, [input.facultyId]);
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_FACULTY_UNAVAILABILITY_SAVED",
      targetType: "SCHEDULE",
      targetId: saved.id,
      targetLabel: names.get(input.facultyId) ?? "Faculty",
      summary: `${id ? "Updated" : "Recorded"} unavailability of ${names.get(input.facultyId) ?? "a faculty member"} from ${input.startDate} to ${input.endDate}`,
      changes: { departmentId, facultyId: input.facultyId, startDate: input.startDate, endDate: input.endDate, weekday: input.weekday ?? null, start: input.start ?? null, end: input.end ?? null, reason: input.reason },
    });
    return saved;
  });
  const [record] = await withNames([row]);
  return { record, affected: await affectedLectures(input) };
}

export async function removeFacultyUnavailability(actor: Actor, id: string): Promise<void> {
  const existing = await prisma.facultyUnavailability.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Unavailability not found");
  await authorizeFor(actor, "EDIT", existing.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const { count } = await tx.facultyUnavailability.deleteMany({ where: { id } });
    if (count === 0) return;
    const names = await userNames(tx, [existing.facultyId]);
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED",
      targetType: "SCHEDULE",
      targetId: id,
      targetLabel: names.get(existing.facultyId) ?? "Faculty",
      summary: `Removed an unavailability period of ${names.get(existing.facultyId) ?? "a faculty member"} (${isoDate(existing.startDate)} to ${isoDate(existing.endDate)})`,
      changes: { departmentId: existing.departmentId, facultyId: existing.facultyId },
    });
  });
}
