import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Resource } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import type { InterventionInput, InterventionListQuery, InterventionStatusInput, InterventionUpdateInput } from "./schemas";
import {
  ACTIVE_INTERVENTION_STATUSES,
  MODULE,
  STATUS_LABELS,
  todayUtc,
  type FollowUpView,
  type InterventionEventView,
  type InterventionView,
  type Paged,
} from "./shared";
import {
  and,
  auditActor,
  authorizeMentoring,
  canSeeConfidential,
  clampPage,
  holdsPermission,
  pageOf,
  personMap,
  personOf,
  studentRefSelect,
  studentResource,
  studentSearch,
  studentWhere,
  toStudentRef,
  withMentoringScope,
} from "./scope";
import { toFollowUpViews } from "./followups";

const include = { student: { select: studentRefSelect } } satisfies Prisma.InterventionInclude;
type Row = Prisma.InterventionGetPayload<{ include: typeof include }>;

const STAFF_ROLES = ["MENTOR", "FACULTY", "HOD_DEAN", "ADMINISTRATOR", "ACADEMIC_COORDINATOR"] as const;
const EDITABLE = ["category", "reason", "description", "actionPlan", "responsibleId", "priority", "confidentialNotes"] as const;

export async function toInterventionViews(rows: Row[], confidential: (studentId: string) => boolean): Promise<InterventionView[]> {
  const people = await personMap(rows.flatMap((r) => [r.responsibleId, r.createdById]));
  return rows.map((r) => ({
    id: r.id,
    student: toStudentRef(r.student),
    category: r.category,
    reason: r.reason,
    description: r.description,
    actionPlan: r.actionPlan,
    responsible: personOf(people, r.responsibleId) ?? { id: r.responsibleId, name: "Removed user" },
    priority: r.priority,
    status: r.status,
    expectedFollowUpOn: r.expectedFollowUpOn,
    resolutionNotes: r.resolutionNotes,
    confidentialNotes: confidential(r.studentId) ? r.confidentialNotes : null,
    createdBy: personOf(people, r.createdById),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    resolvedAt: r.resolvedAt,
  }));
}

async function assertResponsible(id: string) {
  const ok = await prisma.user.count({ where: { id, roles: { some: { role: { in: [...STAFF_ROLES] } } }, profile: { status: "ACTIVE" } } });
  if (!ok) throw AppError.validation("Choose an active staff member as the responsible person");
}

/** Mentors and administrators write interventions; faculty may only refer students in their department. */
async function authorizeCreate(actor: Actor, studentId: string): Promise<{ scoped: Actor; resource: Resource; referral: boolean }> {
  try {
    return { ...(await authorizeMentoring(actor, "CREATE", "mentoring:write", studentId)), referral: false };
  } catch (err) {
    if (!(err instanceof AppError) || err.status !== 403) throw err;
  }
  return { ...(await authorizeMentoring(actor, "CREATE", "mentoring:refer", studentId)), referral: true };
}

export async function createIntervention(actor: Actor, input: InterventionInput): Promise<InterventionView> {
  const { scoped, resource, referral } = await authorizeCreate(actor, input.studentId);
  if (input.confidentialNotes && (referral || !(await canSeeConfidential(actor, scoped, resource)))) {
    throw AppError.forbidden("You cannot record confidential notes for this student");
  }
  if (input.expectedFollowUpOn && input.expectedFollowUpOn < todayUtc()) throw AppError.validation("The follow-up date cannot be in the past");

  let responsibleId = input.responsibleId;
  if (!responsibleId) {
    const mentor = await prisma.mentorAssignment.findFirst({ where: { studentId: input.studentId, endedAt: null }, select: { mentorId: true } });
    responsibleId = referral ? (mentor?.mentorId ?? actor.userId) : actor.userId;
  }
  await assertResponsible(responsibleId);

  const owner = responsibleId;
  const id = await prisma.$transaction(async (tx) => {
    const row = await tx.intervention.create({
      data: {
        studentId: input.studentId,
        category: input.category,
        reason: input.reason,
        description: input.description,
        actionPlan: input.actionPlan,
        responsibleId: owner,
        priority: input.priority,
        expectedFollowUpOn: input.expectedFollowUpOn,
        confidentialNotes: input.confidentialNotes,
        createdById: actor.userId,
        events: { create: { type: "CREATED", toStatus: "OPEN", actorId: actor.userId, note: referral ? "Referred by faculty" : null } },
      },
      select: { id: true },
    });
    if (input.expectedFollowUpOn) {
      await tx.followUp.create({
        data: { studentId: input.studentId, interventionId: row.id, dueDate: input.expectedFollowUpOn, note: `Follow up: ${input.reason}`.slice(0, 1000), assignedToId: owner, createdById: actor.userId },
      });
    }
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "MENTORING_INTERVENTION_CREATED",
      targetType: "MENTORING",
      targetId: input.studentId,
      summary: `Support intervention created (${input.category.toLowerCase()}, ${input.priority.toLowerCase()} priority)`,
      changes: { interventionId: row.id, category: input.category, priority: input.priority, responsibleId: owner, referral, hasConfidentialNotes: !!input.confidentialNotes },
    });
    return row.id;
  });
  return (await getIntervention(actor, id, { audit: false })).intervention;
}

async function loadRow(id: string): Promise<Row> {
  const row = await prisma.intervention.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Intervention not found");
  return row;
}

/** Read access: the student is in the actor's mentoring scope, or the actor is faculty who raised this referral. */
async function authorizeRead(actor: Actor, row: Row): Promise<{ scoped: Actor; resource: Resource }> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [scoped, resource] = await Promise.all([withMentoringScope(actor), studentResource(row.studentId)]);
  const allowed = can(scoped, "mentoring:read", resource) || (row.createdById === actor.userId && can(scoped, "mentoring:refer", resource));
  if (!allowed) throw AppError.forbidden();
  return { scoped, resource };
}

export async function getIntervention(actor: Actor, id: string, opts: { audit?: boolean } = {}) {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeRead(actor, row);
  const confidential = await canSeeConfidential(actor, scoped, resource);
  const [[intervention], events, followUps] = await Promise.all([
    toInterventionViews([row], () => confidential),
    prisma.interventionEvent.findMany({ where: { interventionId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
    prisma.followUp.findMany({ where: { interventionId: id }, include: { student: { select: studentRefSelect } }, orderBy: [{ dueDate: "desc" }, { id: "asc" }] }),
  ]);
  const people = await personMap(events.map((e) => e.actorId));
  const eventViews: InterventionEventView[] = events.map((e) => ({
    id: e.id,
    type: e.type,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    note: e.note,
    actor: personOf(people, e.actorId),
    createdAt: e.createdAt,
  }));
  if (confidential && row.confidentialNotes && opts.audit !== false) {
    await recordAudit(prisma, { actor: auditActor(actor), action: "MENTORING_CONFIDENTIAL_VIEWED", targetType: "MENTORING", targetId: row.studentId, targetLabel: row.student.user.name, summary: "Confidential intervention notes viewed", changes: { interventionId: id } });
  }
  const followUpViews: FollowUpView[] = await toFollowUpViews(followUps);
  return { intervention, events: eventViews, followUps: followUpViews };
}

export async function updateIntervention(actor: Actor, id: string, input: InterventionUpdateInput): Promise<InterventionView> {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeMentoring(actor, "EDIT", "mentoring:write", row.studentId);
  if (row.status === "CLOSED") throw AppError.conflict("A closed intervention cannot be edited");
  if (input.confidentialNotes !== undefined && !(await canSeeConfidential(actor, scoped, resource))) throw AppError.forbidden("You cannot change confidential notes for this student");
  if (input.responsibleId && input.responsibleId !== row.responsibleId) await assertResponsible(input.responsibleId);

  const changed = EDITABLE.filter((k) => input[k] !== undefined && (input[k] ?? null) !== (row[k] ?? null));
  if (!changed.length) return (await getIntervention(actor, id, { audit: false })).intervention;

  await prisma.$transaction(async (tx) => {
    await tx.mentoringRevision.create({
      data: { entityType: "INTERVENTION", entityId: id, studentId: row.studentId, changedById: actor.userId, snapshot: Object.fromEntries(EDITABLE.map((k) => [k, row[k]])) },
    });
    await tx.intervention.update({ where: { id }, data: { ...Object.fromEntries(changed.map((k) => [k, input[k]])), updatedById: actor.userId } });
    await tx.interventionEvent.create({ data: { interventionId: id, type: "UPDATED", actorId: actor.userId, note: `Updated ${changed.map((c) => (c === "confidentialNotes" ? "confidential notes" : c)).join(", ")}` } });
    await recordAudit(tx, { actor: auditActor(actor), action: "MENTORING_INTERVENTION_UPDATED", targetType: "MENTORING", targetId: row.studentId, summary: "Support intervention updated", changes: { interventionId: id, fields: changed } });
  });
  return (await getIntervention(actor, id, { audit: false })).intervention;
}

export async function changeInterventionStatus(actor: Actor, id: string, input: InterventionStatusInput): Promise<InterventionView> {
  const row = await loadRow(id);
  await authorizeMentoring(actor, "EDIT", "mentoring:write", row.studentId);
  if (row.status === "CLOSED") throw AppError.conflict("A closed intervention cannot change status");
  if (input.status === row.status) throw AppError.validation(`The intervention is already ${STATUS_LABELS[row.status].toLowerCase()}`);
  const finishing = input.status === "RESOLVED" || input.status === "CLOSED";
  const resolutionNotes = input.resolutionNotes ?? row.resolutionNotes ?? undefined;
  if (finishing && !resolutionNotes) throw AppError.validation("Resolution notes are required to resolve or close an intervention");
  if (input.nextFollowUpDate && input.nextFollowUpDate < todayUtc()) throw AppError.validation("The follow-up date cannot be in the past");
  if (input.status === "FOLLOW_UP_REQUIRED" && !input.nextFollowUpDate) {
    const pending = await prisma.followUp.count({ where: { interventionId: id, status: "PENDING" } });
    if (!pending) throw AppError.validation("Set a follow-up date when an intervention needs follow-up");
  }

  await prisma.$transaction(async (tx) => {
    await tx.intervention.update({
      where: { id },
      data: {
        status: input.status,
        resolutionNotes: finishing ? resolutionNotes : undefined,
        resolvedAt: finishing ? new Date() : null,
        updatedById: actor.userId,
        ...(input.nextFollowUpDate ? { expectedFollowUpOn: input.nextFollowUpDate } : {}),
      },
    });
    await tx.interventionEvent.create({ data: { interventionId: id, type: "STATUS_CHANGED", fromStatus: row.status, toStatus: input.status, note: input.note ?? (finishing ? resolutionNotes : null), actorId: actor.userId } });
    if (input.nextFollowUpDate && !finishing) {
      await tx.followUp.create({
        data: { studentId: row.studentId, interventionId: id, dueDate: input.nextFollowUpDate, note: (input.note ?? `Follow up: ${row.reason}`).slice(0, 1000), assignedToId: row.responsibleId, createdById: actor.userId },
      });
    }
    if (finishing) {
      await tx.followUp.updateMany({
        where: { interventionId: id, status: "PENDING" },
        data: { status: "CANCELLED", completedAt: new Date(), completedById: actor.userId, completionNotes: `Cancelled: intervention ${STATUS_LABELS[input.status].toLowerCase()}` },
      });
    }
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "MENTORING_INTERVENTION_STATUS_CHANGED",
      targetType: "MENTORING",
      targetId: row.studentId,
      summary: `Intervention ${STATUS_LABELS[row.status].toLowerCase()} → ${STATUS_LABELS[input.status].toLowerCase()}`,
      changes: { interventionId: id, from: row.status, to: input.status },
    });
  });
  return (await getIntervention(actor, id, { audit: false })).intervention;
}

export async function listInterventions(actor: Actor, query: InterventionListQuery): Promise<Paged<InterventionView>> {
  await authorizeModule(actor, MODULE, "VIEW");
  const scoped = await withMentoringScope(actor);
  if (!holdsPermission(scoped, "mentoring:read") && !holdsPermission(scoped, "mentoring:refer")) throw AppError.forbidden();
  if (query.studentId) await authorizeMentoring(actor, "VIEW", "mentoring:read", query.studentId).catch(() => authorizeMentoring(actor, "VIEW", "mentoring:refer", query.studentId as string));

  const where: Prisma.InterventionWhereInput = {
    ...(query.studentId ? { studentId: query.studentId } : {}),
    ...(query.status ? { status: query.status } : query.scope === "active" ? { status: { in: [...ACTIVE_INTERVENTION_STATUSES] } } : {}),
    ...(query.category ? { category: query.category } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    AND: [
      { OR: [{ student: and(studentWhere(scoped, "mentoring:read")) }, { createdById: actor.userId, student: and(studentWhere(scoped, "mentoring:refer")) }] },
      ...(query.q ? [{ OR: [{ reason: { contains: query.q, mode: "insensitive" as const } }, { student: studentSearch(query.q) }] }] : []),
    ],
  };
  const total = await prisma.intervention.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.intervention.findMany({ where, include, orderBy: [{ updatedAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize })
    : [];
  // Lists never carry confidential notes.
  return pageOf(await toInterventionViews(rows, () => false), total, page, query.pageSize);
}
