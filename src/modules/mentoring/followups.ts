import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { FollowUpCompleteInput, FollowUpInput, FollowUpListQuery } from "./schemas";
import { and, auditActor, authorizeMentoring, authorizeMentoringList, clampPage, pageOf, personMap, personOf, studentRefSelect, studentSearch, studentWhere, toStudentRef } from "./scope";
import { followUpState, todayUtc, type FollowUpView, type Paged } from "./shared";

const include = { student: { select: studentRefSelect } } satisfies Prisma.FollowUpInclude;
type Row = Prisma.FollowUpGetPayload<{ include: typeof include }>;

export async function toFollowUpViews(rows: Row[]): Promise<FollowUpView[]> {
  const people = await personMap(rows.map((r) => r.assignedToId));
  const today = todayUtc();
  return rows.map((r) => ({
    id: r.id,
    student: toStudentRef(r.student),
    dueDate: r.dueDate,
    note: r.note,
    status: r.status,
    state: followUpState(r, today),
    assignedTo: personOf(people, r.assignedToId) ?? { id: r.assignedToId, name: "Removed user" },
    completedAt: r.completedAt,
    completionNotes: r.completionNotes,
    sessionId: r.sessionId,
    interventionId: r.interventionId,
    createdAt: r.createdAt,
  }));
}

async function loadRow(id: string): Promise<Row> {
  const row = await prisma.followUp.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Follow-up not found");
  return row;
}

export async function createFollowUp(actor: Actor, input: FollowUpInput): Promise<FollowUpView> {
  await authorizeMentoring(actor, "CREATE", "mentoring:write", input.studentId);
  if (input.dueDate < todayUtc()) throw AppError.validation("The follow-up date cannot be in the past");
  // A link must point at a record of the same student, or the follow-up would leak across students.
  if (input.sessionId && !(await prisma.mentoringSession.count({ where: { id: input.sessionId, studentId: input.studentId } }))) throw AppError.validation("The linked session does not belong to this student");
  if (input.interventionId && !(await prisma.intervention.count({ where: { id: input.interventionId, studentId: input.studentId } }))) throw AppError.validation("The linked intervention does not belong to this student");
  const assignedToId = input.assignedToId ?? actor.userId;
  if (!(await prisma.user.count({ where: { id: assignedToId, profile: { status: "ACTIVE" } } }))) throw AppError.validation("The assigned person is not an active user");

  const created = await prisma.$transaction(async (tx) => {
    const row = await tx.followUp.create({
      data: { studentId: input.studentId, sessionId: input.sessionId, interventionId: input.interventionId, dueDate: input.dueDate, note: input.note, assignedToId, createdById: actor.userId },
      include,
    });
    await recordAudit(tx, { actor: auditActor(actor), action: "MENTORING_FOLLOWUP_CREATED", targetType: "MENTORING", targetId: input.studentId, summary: "Follow-up scheduled", changes: { followUpId: row.id, dueDate: input.dueDate.toISOString().slice(0, 10), assignedToId } });
    return row;
  });
  return (await toFollowUpViews([created]))[0];
}

/** Completes a pending follow-up with notes; optionally schedules the next one with the same links. */
export async function completeFollowUp(actor: Actor, id: string, input: FollowUpCompleteInput): Promise<FollowUpView> {
  const row = await loadRow(id);
  await authorizeMentoring(actor, "EDIT", "mentoring:write", row.studentId);
  if (row.status !== "PENDING") throw AppError.conflict("This follow-up is already closed");
  if (input.nextDueDate && input.nextDueDate < todayUtc()) throw AppError.validation("The next follow-up date cannot be in the past");

  const updated = await prisma.$transaction(async (tx) => {
    // The status guard makes a double submit a no-op instead of a second completion.
    const done = await tx.followUp.updateMany({ where: { id, status: "PENDING" }, data: { status: "COMPLETED", completedAt: new Date(), completedById: actor.userId, completionNotes: input.completionNotes } });
    if (done.count !== 1) throw AppError.conflict("This follow-up was already completed");
    if (input.nextDueDate) {
      await tx.followUp.create({
        data: { studentId: row.studentId, sessionId: row.sessionId, interventionId: row.interventionId, dueDate: input.nextDueDate, note: input.nextNote ?? row.note, assignedToId: row.assignedToId, createdById: actor.userId },
      });
    }
    await recordAudit(tx, { actor: auditActor(actor), action: "MENTORING_FOLLOWUP_COMPLETED", targetType: "MENTORING", targetId: row.studentId, summary: input.nextDueDate ? "Follow-up completed; next follow-up scheduled" : "Follow-up completed", changes: { followUpId: id, nextDueDate: input.nextDueDate?.toISOString().slice(0, 10) ?? null } });
    return tx.followUp.findUniqueOrThrow({ where: { id }, include });
  });
  return (await toFollowUpViews([updated]))[0];
}

export async function cancelFollowUp(actor: Actor, id: string, reason: string): Promise<FollowUpView> {
  const row = await loadRow(id);
  await authorizeMentoring(actor, "EDIT", "mentoring:write", row.studentId);
  if (row.status !== "PENDING") throw AppError.conflict("This follow-up is already closed");
  const updated = await prisma.$transaction(async (tx) => {
    const done = await tx.followUp.updateMany({ where: { id, status: "PENDING" }, data: { status: "CANCELLED", completedAt: new Date(), completedById: actor.userId, completionNotes: reason } });
    if (done.count !== 1) throw AppError.conflict("This follow-up was already closed");
    await recordAudit(tx, { actor: auditActor(actor), action: "MENTORING_FOLLOWUP_CANCELLED", targetType: "MENTORING", targetId: row.studentId, summary: "Follow-up cancelled", changes: { followUpId: id } });
    return tx.followUp.findUniqueOrThrow({ where: { id }, include });
  });
  return (await toFollowUpViews([updated]))[0];
}

export async function listFollowUps(actor: Actor, query: FollowUpListQuery): Promise<Paged<FollowUpView>> {
  const scoped = await authorizeMentoringList(actor);
  if (query.studentId) await authorizeMentoring(actor, "VIEW", "mentoring:read", query.studentId);
  const today = todayUtc();
  const status: Prisma.FollowUpWhereInput =
    query.view === "open" ? { status: "PENDING" } : query.view === "overdue" ? { status: "PENDING", dueDate: { lt: today } } : query.view === "completed" ? { status: { in: ["COMPLETED", "CANCELLED"] } } : {};
  const where: Prisma.FollowUpWhereInput = {
    ...status,
    ...(query.studentId ? { studentId: query.studentId } : {}),
    student: and(studentWhere(scoped), studentSearch(query.q)),
  };
  const total = await prisma.followUp.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const finished = query.view === "completed";
  const rows = total
    ? await prisma.followUp.findMany({
        where,
        include,
        orderBy: [{ dueDate: finished ? "desc" : "asc" }, { id: "asc" }],
        skip: (page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return pageOf(await toFollowUpViews(rows), total, page, query.pageSize);
}
