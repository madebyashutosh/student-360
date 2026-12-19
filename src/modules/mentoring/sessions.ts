import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import type { SessionInput, SessionListQuery, SessionUpdateInput } from "./schemas";
import {
  and,
  auditActor,
  authorizeMentoring,
  authorizeMentoringList,
  canSeeConfidential,
  clampPage,
  pageOf,
  personMap,
  personOf,
  studentRefSelect,
  studentWhere,
  toStudentRef,
} from "./scope";
import { todayUtc, type Paged, type SessionView } from "./shared";

const include = { student: { select: studentRefSelect } } satisfies Prisma.MentoringSessionInclude;
type SessionRow = Prisma.MentoringSessionGetPayload<{ include: typeof include }>;

const EDITABLE = ["meetingDate", "meetingType", "summary", "academicObservations", "generalObservations", "supportNeeds", "nextSteps", "confidentialNotes"] as const;

async function revisionCounts(ids: string[]): Promise<Map<string, number>> {
  if (!ids.length) return new Map();
  const rows = await prisma.mentoringRevision.groupBy({ by: ["entityId"], where: { entityType: "SESSION", entityId: { in: ids } }, _count: { _all: true } });
  return new Map(rows.map((r) => [r.entityId, r._count._all]));
}

/** `confidential(studentId)` decides per student whether the notes may be returned. */
export async function toSessionViews(rows: SessionRow[], confidential: (studentId: string) => boolean): Promise<SessionView[]> {
  const [people, revisions] = await Promise.all([personMap(rows.flatMap((r) => [r.mentorId, r.createdById])), revisionCounts(rows.map((r) => r.id))]);
  return rows.map((r) => ({
    id: r.id,
    student: toStudentRef(r.student),
    mentor: personOf(people, r.mentorId) ?? { id: r.mentorId, name: "Removed user" },
    meetingDate: r.meetingDate,
    meetingType: r.meetingType,
    summary: r.summary,
    academicObservations: r.academicObservations,
    generalObservations: r.generalObservations,
    supportNeeds: r.supportNeeds,
    nextSteps: r.nextSteps,
    confidentialNotes: confidential(r.studentId) ? r.confidentialNotes : null,
    createdBy: personOf(people, r.createdById),
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    revisions: revisions.get(r.id) ?? 0,
  }));
}

export async function createSession(actor: Actor, input: SessionInput): Promise<SessionView> {
  const { scoped, resource } = await authorizeMentoring(actor, "CREATE", "mentoring:write", input.studentId);
  if (input.meetingDate > todayUtc()) throw AppError.validation("The meeting date cannot be in the future");
  if (input.nextFollowUpDate && input.nextFollowUpDate < input.meetingDate) throw AppError.validation("The follow-up date cannot be before the meeting date");
  if (input.confidentialNotes && !(await canSeeConfidential(actor, scoped, resource))) throw AppError.forbidden("You cannot record confidential notes for this student");

  const id = await prisma.$transaction(async (tx) => {
    const session = await tx.mentoringSession.create({
      data: {
        studentId: input.studentId,
        mentorId: actor.userId,
        meetingDate: input.meetingDate,
        meetingType: input.meetingType,
        summary: input.summary,
        academicObservations: input.academicObservations,
        generalObservations: input.generalObservations,
        supportNeeds: input.supportNeeds,
        nextSteps: input.nextSteps,
        confidentialNotes: input.confidentialNotes,
        createdById: actor.userId,
      },
      select: { id: true },
    });
    if (input.nextFollowUpDate) {
      await tx.followUp.create({
        data: {
          studentId: input.studentId,
          sessionId: session.id,
          dueDate: input.nextFollowUpDate,
          note: input.nextSteps?.slice(0, 1000) ?? "Follow up on the mentoring session",
          assignedToId: actor.userId,
          createdById: actor.userId,
        },
      });
    }
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "MENTORING_SESSION_CREATED",
      targetType: "MENTORING",
      targetId: input.studentId,
      summary: "Mentoring session recorded",
      changes: { sessionId: session.id, meetingType: input.meetingType, hasConfidentialNotes: !!input.confidentialNotes, followUpDate: input.nextFollowUpDate?.toISOString().slice(0, 10) ?? null },
    });
    return session.id;
  });
  return getSession(actor, id, { audit: false });
}

async function loadSession(id: string): Promise<SessionRow> {
  const row = await prisma.mentoringSession.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Mentoring session not found");
  return row;
}

/** Previous versions are written before each edit; nothing is overwritten silently. Audit stores field names only. */
export async function updateSession(actor: Actor, id: string, input: SessionUpdateInput): Promise<SessionView> {
  const existing = await loadSession(id);
  const { scoped, resource } = await authorizeMentoring(actor, "EDIT", "mentoring:write", existing.studentId);
  const confidential = await canSeeConfidential(actor, scoped, resource);
  if (input.confidentialNotes !== undefined && !confidential) throw AppError.forbidden("You cannot change confidential notes for this student");
  if (input.meetingDate && input.meetingDate > todayUtc()) throw AppError.validation("The meeting date cannot be in the future");

  const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : (a ?? null) === (b ?? null));
  const changed = EDITABLE.filter((k) => input[k] !== undefined && !same(input[k], existing[k]));
  if (!changed.length) return getSession(actor, id, { audit: false });

  await prisma.$transaction(async (tx) => {
    await tx.mentoringRevision.create({
      data: {
        entityType: "SESSION",
        entityId: id,
        studentId: existing.studentId,
        changedById: actor.userId,
        snapshot: Object.fromEntries(EDITABLE.map((k) => [k, existing[k] instanceof Date ? (existing[k] as Date).toISOString() : existing[k]])),
      },
    });
    await tx.mentoringSession.update({
      where: { id },
      data: { ...Object.fromEntries(changed.map((k) => [k, input[k]])), updatedById: actor.userId },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "MENTORING_SESSION_UPDATED",
      targetType: "MENTORING",
      targetId: existing.studentId,
      summary: "Mentoring session updated",
      changes: { sessionId: id, fields: changed },
    });
  });
  return getSession(actor, id, { audit: false });
}

/** One session. Returning confidential notes to a cleared viewer is itself audit-logged. */
export async function getSession(actor: Actor, id: string, opts: { audit?: boolean } = {}): Promise<SessionView> {
  const row = await loadSession(id);
  const { scoped, resource } = await authorizeMentoring(actor, "VIEW", "mentoring:read", row.studentId);
  const confidential = await canSeeConfidential(actor, scoped, resource);
  const [view] = await toSessionViews([row], () => confidential);
  if (confidential && row.confidentialNotes && opts.audit !== false) {
    await recordAudit(prisma, { actor: auditActor(actor), action: "MENTORING_CONFIDENTIAL_VIEWED", targetType: "MENTORING", targetId: row.studentId, targetLabel: row.student.user.name, summary: "Confidential session notes viewed", changes: { sessionId: id } });
  }
  return view;
}

export interface RevisionView {
  id: string;
  createdAt: Date;
  changedBy: string | null;
  snapshot: Record<string, unknown>;
}

/** Earlier versions of a session or intervention, with confidential notes removed unless the viewer is cleared. */
export async function listRevisions(actor: Actor, entityType: "SESSION" | "INTERVENTION", entityId: string): Promise<RevisionView[]> {
  const first = await prisma.mentoringRevision.findFirst({ where: { entityType, entityId }, select: { studentId: true } });
  const owner =
    first?.studentId ??
    (entityType === "SESSION"
      ? (await prisma.mentoringSession.findUnique({ where: { id: entityId }, select: { studentId: true } }))?.studentId
      : (await prisma.intervention.findUnique({ where: { id: entityId }, select: { studentId: true } }))?.studentId);
  if (!owner) throw AppError.notFound("Record not found");
  const { scoped, resource } = await authorizeMentoring(actor, "VIEW", "mentoring:read", owner);
  const confidential = await canSeeConfidential(actor, scoped, resource);
  const rows = await prisma.mentoringRevision.findMany({ where: { entityType, entityId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
  const people = await personMap(rows.map((r) => r.changedById));
  return rows.map((r) => {
    const snapshot = (r.snapshot && typeof r.snapshot === "object" && !Array.isArray(r.snapshot) ? { ...r.snapshot } : {}) as Record<string, unknown>;
    if (!confidential) delete snapshot.confidentialNotes;
    return { id: r.id, createdAt: r.createdAt, changedBy: personOf(people, r.changedById)?.name ?? null, snapshot };
  });
}

export async function listSessions(actor: Actor, query: SessionListQuery): Promise<Paged<SessionView>> {
  const scoped = await authorizeMentoringList(actor);
  if (query.studentId) await authorizeMentoring(actor, "VIEW", "mentoring:read", query.studentId);
  const q = query.q;
  const where: Prisma.MentoringSessionWhereInput = {
    ...(query.studentId ? { studentId: query.studentId } : {}),
    ...(query.mentorId ? { mentorId: query.mentorId } : {}),
    ...(query.from || query.to ? { meetingDate: { gte: query.from, lte: query.to } } : {}),
    // Search covers general fields only, never confidential notes.
    ...(q
      ? {
          OR: [
            { summary: { contains: q, mode: "insensitive" } },
            { generalObservations: { contains: q, mode: "insensitive" } },
            { academicObservations: { contains: q, mode: "insensitive" } },
            { student: { user: { name: { contains: q, mode: "insensitive" } } } },
            { student: { user: { profile: { institutionalId: { contains: q, mode: "insensitive" } } } } },
          ],
        }
      : {}),
    student: and(studentWhere(scoped)),
  };
  const total = await prisma.mentoringSession.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.mentoringSession.findMany({ where, include, orderBy: [{ meetingDate: "desc" }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize })
    : [];
  // Lists never carry confidential notes; open a session to read them.
  return pageOf(await toSessionViews(rows, () => false), total, page, query.pageSize);
}
