import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, pageOf, personMap, personOf, studentRefSelect, studentSearch, toStudentRef } from "@/modules/mentoring";
import { activeDocumentCounts, toDocumentViews } from "./documents";
import type { AddParticipantsInput, ParticipationListQuery, ParticipationUpdateInput } from "./schemas";
import { auditActor, authorizeForStudent, authorizeList, moduleActions, participationVisibility, withEventsScope } from "./scope";
import { MODULE, academicYearRange, eventStatus, type Paged, type ParticipationRole, type ParticipationView } from "./shared";

const include = {
  student: { select: studentRefSelect },
  event: { select: { id: true, name: true, category: true, startDate: true, endDate: true, cancelledAt: true } },
} satisfies Prisma.EventParticipationInclude;
type Row = Prisma.EventParticipationGetPayload<{ include: typeof include }>;

const TEAM_ROLES: readonly ParticipationRole[] = ["TEAM_MEMBER", "REPRESENTATIVE"];

export async function toParticipationViews(rows: Row[], opts: { withDocuments?: boolean } = {}): Promise<ParticipationView[]> {
  const ids = rows.map((r) => r.id);
  const [people, counts, docs] = await Promise.all([
    personMap(rows.map((r) => r.createdById)),
    activeDocumentCounts("participationId", ids),
    opts.withDocuments && ids.length ? prisma.eventDocument.findMany({ where: { participationId: { in: ids } }, orderBy: [{ uploadedAt: "asc" }, { id: "asc" }] }) : Promise.resolve([]),
  ]);
  const docViews = await toDocumentViews(docs);
  const byParticipation = new Map<string, typeof docViews>();
  docs.forEach((d, i) => byParticipation.set(d.participationId!, [...(byParticipation.get(d.participationId!) ?? []), docViews[i]]));
  return rows.map((r) => ({
    id: r.id,
    event: { id: r.event.id, name: r.event.name, category: r.event.category, startDate: r.event.startDate, endDate: r.event.endDate, status: eventStatus(r.event) },
    student: toStudentRef(r.student),
    role: r.role,
    participationDate: r.participationDate,
    teamName: r.teamName,
    teamMembers: r.teamMembers,
    result: r.result,
    position: r.position,
    verificationStatus: r.verificationStatus,
    createdBy: personOf(people, r.createdById),
    createdAt: r.createdAt,
    documents: byParticipation.get(r.id) ?? [],
    documentCount: counts.get(r.id) ?? 0,
  }));
}

function checkRoleAgainstEvent(role: ParticipationRole, mode: "INDIVIDUAL" | "TEAM" | "INDIVIDUAL_OR_TEAM", team: { teamName?: string | null; teamMembers?: string[] }) {
  if (mode === "INDIVIDUAL" && role === "TEAM_MEMBER") throw AppError.validation("This event accepts individual participation only", [{ path: ["role"], message: "This event accepts individual participation only" }]);
  if (mode === "TEAM" && role === "INDIVIDUAL") throw AppError.validation("This event accepts team participation only", [{ path: ["role"], message: "This event accepts team participation only" }]);
  if (!TEAM_ROLES.includes(role) && (team.teamName || team.teamMembers?.length)) {
    throw AppError.validation("Team details apply only to team participants and representatives", [{ path: ["teamName"], message: "Choose a team role to add team details" }]);
  }
}

export interface AddParticipantsResult {
  added: number;
  alreadyRecorded: { studentId: string; name: string }[];
}

/** Records many students against one event in a single step. Students already recorded for the event are reported, not duplicated. */
export async function addParticipants(actor: Actor, input: AddParticipantsInput): Promise<AddParticipantsResult> {
  await authorizeModule(actor, MODULE, "CREATE");
  const scoped = await withEventsScope(actor);
  const event = await prisma.event.findUnique({ where: { id: input.eventId }, select: { id: true, name: true, startDate: true, endDate: true, cancelledAt: true, participationMode: true } });
  if (!event) throw AppError.notFound("Event not found");
  if (event.cancelledAt) throw AppError.validation("Participation cannot be recorded for a cancelled event");
  checkRoleAgainstEvent(input.role, event.participationMode, input);
  const date = input.participationDate ?? event.startDate;
  if (date < event.startDate || date > event.endDate) {
    throw AppError.validation("The participation date must fall within the event dates", [{ path: ["participationDate"], message: "Choose a date within the event dates" }]);
  }

  const ids = [...new Set(input.studentIds)];
  const students = await prisma.studentProfile.findMany({
    where: { userId: { in: ids } },
    select: { userId: true, user: { select: { name: true, profile: { select: { departmentId: true } } } } },
  });
  if (students.length !== ids.length) throw AppError.notFound("One or more students were not found");
  // All-or-nothing: a student outside the actor's scope blocks the whole request rather than being skipped.
  for (const s of students) {
    if (!can(scoped, "achievement:write", { studentId: s.userId, departmentId: s.user.profile?.departmentId ?? undefined })) throw AppError.forbidden();
  }

  const existing = await prisma.eventParticipation.findMany({ where: { eventId: event.id, studentId: { in: ids } }, select: { studentId: true } });
  const taken = new Set(existing.map((e) => e.studentId));
  const fresh = students.filter((s) => !taken.has(s.userId));
  const now = new Date();
  if (fresh.length) {
    await prisma.$transaction(async (tx) => {
      await tx.eventParticipation.createMany({
        data: fresh.map((s) => ({
          eventId: event.id,
          studentId: s.userId,
          role: input.role,
          participationDate: date,
          teamName: input.teamName,
          teamMembers: input.teamMembers,
          result: input.result,
          position: input.position,
          verificationStatus: "APPROVED" as const,
          verifiedById: actor.userId,
          verifiedAt: now,
          createdById: actor.userId,
        })),
        skipDuplicates: true,
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "PARTICIPATION_ADDED",
        targetType: "EVENTS",
        targetId: event.id,
        targetLabel: event.name,
        summary: `Participation recorded for ${fresh.length} student${fresh.length === 1 ? "" : "s"}`,
        changes: { role: input.role, studentIds: fresh.map((s) => s.userId).slice(0, 50), count: fresh.length },
      });
    });
  }
  return { added: fresh.length, alreadyRecorded: students.filter((s) => taken.has(s.userId)).map((s) => ({ studentId: s.userId, name: s.user.name })) };
}

async function loadRow(id: string): Promise<Row> {
  const row = await prisma.eventParticipation.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Participation record not found");
  return row;
}

export async function getParticipation(actor: Actor, id: string): Promise<ParticipationView> {
  const row = await loadRow(id);
  await authorizeForStudent(actor, "VIEW", "achievement:read", row.studentId);
  return (await toParticipationViews([row], { withDocuments: true }))[0];
}

const EDITABLE = ["role", "participationDate", "teamName", "teamMembers", "result", "position"] as const;
const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : JSON.stringify(a ?? null) === JSON.stringify(b ?? null));

export async function updateParticipation(actor: Actor, id: string, input: ParticipationUpdateInput): Promise<ParticipationView> {
  const existing = await loadRow(id);
  await authorizeForStudent(actor, "EDIT", "achievement:write", existing.studentId);
  const event = await prisma.event.findUniqueOrThrow({ where: { id: existing.eventId }, select: { participationMode: true, startDate: true, endDate: true } });
  const next = { ...existing, ...Object.fromEntries(EDITABLE.filter((k) => input[k] !== undefined).map((k) => [k, input[k]])) } as Row;
  checkRoleAgainstEvent(next.role, event.participationMode, next);
  if (next.participationDate < event.startDate || next.participationDate > event.endDate) {
    throw AppError.validation("The participation date must fall within the event dates", [{ path: ["participationDate"], message: "Choose a date within the event dates" }]);
  }
  const changed = EDITABLE.filter((k) => input[k] !== undefined && !same(input[k], existing[k]));
  if (!changed.length) return getParticipation(actor, id);
  await prisma.$transaction(async (tx) => {
    await tx.eventParticipation.update({ where: { id }, data: { ...Object.fromEntries(changed.map((k) => [k, input[k]])), updatedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "PARTICIPATION_UPDATED",
      targetType: "EVENTS",
      targetId: existing.eventId,
      targetLabel: existing.event.name,
      summary: "Participation updated",
      changes: { participationId: id, studentId: existing.studentId, before: Object.fromEntries(changed.map((k) => [k, existing[k]])), after: Object.fromEntries(changed.map((k) => [k, input[k]])) },
    });
  });
  return getParticipation(actor, id);
}

/** Removes a participation record. The audit entry keeps what was removed; its documents are retired with it. */
export async function removeParticipation(actor: Actor, id: string): Promise<void> {
  const existing = await loadRow(id);
  await authorizeForStudent(actor, "DELETE", "achievement:write", existing.studentId);
  await prisma.$transaction(async (tx) => {
    await tx.eventParticipation.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "PARTICIPATION_REMOVED",
      targetType: "EVENTS",
      targetId: existing.eventId,
      targetLabel: existing.event.name,
      summary: "Participation removed",
      changes: { participationId: id, studentId: existing.studentId, role: existing.role, result: existing.result, position: existing.position },
    });
  });
}

export async function listParticipation(actor: Actor, query: ParticipationListQuery): Promise<Paged<ParticipationView>> {
  const scoped = await authorizeList(actor);
  if (query.studentId) await authorizeForStudent(actor, "VIEW", "achievement:read", query.studentId);
  const actions = await moduleActions(actor);
  const range = query.academicYear ? academicYearRange(query.academicYear) : null;
  const where: Prisma.EventParticipationWhereInput = {
    ...(query.eventId ? { eventId: query.eventId } : {}),
    ...(query.studentId ? { studentId: query.studentId } : {}),
    ...(query.role ? { role: query.role } : {}),
    ...(query.eventCategory ? { event: { category: query.eventCategory } } : {}),
    ...(range ? { participationDate: { gte: range.gte, lt: range.lt } } : {}),
    ...(query.q ? { OR: [{ event: { name: { contains: query.q, mode: "insensitive" } } }, { student: studentSearch(query.q) }] } : {}),
    ...participationVisibility(scoped, actions),
  };
  const total = await prisma.eventParticipation.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total ? await prisma.eventParticipation.findMany({ where, include, orderBy: [{ participationDate: "desc" }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize }) : [];
  return pageOf(await toParticipationViews(rows), total, page, query.pageSize);
}
