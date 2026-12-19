import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Resource } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { clampPage, pageOf, personMap, personOf, studentRefSelect, studentSearch, toStudentRef } from "@/modules/mentoring";
import { activeDocumentCounts, listDocuments } from "./documents";
import type { AchievementCreateInput, AchievementListQuery, AchievementSubmitInput, AchievementUpdateInput } from "./schemas";
import {
  achievementVisibility,
  auditActor,
  authorizeForStudent,
  authorizeList,
  canVerifyFor,
  moduleActions,
  seesUnapproved,
  type ModuleActions,
} from "./scope";
import {
  OPEN_REVIEW_STATUSES,
  academicYearOf,
  academicYearRange,
  afterEdit,
  isOwnRecord,
  type AchievementView,
  type Paged,
  type RevisionView,
  type VerificationEventView,
} from "./shared";

export const include = { student: { select: studentRefSelect } } satisfies Prisma.AchievementInclude;
export type AchievementRow = Prisma.AchievementGetPayload<{ include: typeof include }>;

const EDITABLE = ["title", "category", "description", "eventId", "eventName", "organizer", "achievementDate", "level", "position", "awardDetails", "isTeam", "teamMembers", "links"] as const;

export interface ViewContext {
  scoped: Actor;
  actions: ModuleActions;
}

export async function viewContext(actor: Actor, scoped: Actor): Promise<ViewContext> {
  return { scoped, actions: await moduleActions(actor) };
}

/** The student relation only carries the department name for display, so department ids for scope checks are resolved once per page. */
export async function toAchievementViews(rows: AchievementRow[], ctx: ViewContext, opts: { withDocuments?: boolean } = {}): Promise<AchievementView[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const studentIds = [...new Set(rows.map((r) => r.studentId))];
  const [people, counts, profiles] = await Promise.all([
    personMap(rows.flatMap((r) => [r.createdById, r.reviewedById])),
    activeDocumentCounts("achievementId", ids),
    prisma.userProfile.findMany({ where: { userId: { in: studentIds } }, select: { userId: true, departmentId: true } }),
  ]);
  const dept = new Map(profiles.map((p) => [p.userId, p.departmentId ?? undefined]));
  const docs = new Map<string, AchievementView["documents"]>();
  if (opts.withDocuments) for (const r of rows) docs.set(r.id, await listDocuments({ type: "ACHIEVEMENT", id: r.id }));

  return rows.map((r) => {
    const resource: Resource = { studentId: r.studentId, departmentId: dept.get(r.studentId) };
    const reviewer = canVerifyFor(ctx.scoped, resource, ctx.actions);
    const open = (OPEN_REVIEW_STATUSES as readonly string[]).includes(r.status);
    const own = isOwnRecord(ctx.scoped.userId, r);
    const editable =
      afterEdit(r.status) !== null &&
      (ctx.scoped.studentId === r.studentId
        ? r.source === "STUDENT" && ctx.actions.create && can(ctx.scoped, "achievement:submit", resource)
        : ctx.actions.edit && can(ctx.scoped, "achievement:write", resource));
    return {
      id: r.id,
      student: toStudentRef(r.student),
      title: r.title,
      category: r.category,
      description: r.description,
      eventId: r.eventId,
      eventName: r.eventName,
      organizer: r.organizer,
      achievementDate: r.achievementDate,
      academicYear: academicYearOf(r.achievementDate),
      level: r.level,
      position: r.position,
      awardDetails: r.awardDetails,
      isTeam: r.isTeam,
      teamMembers: r.teamMembers,
      links: r.links,
      source: r.source,
      status: r.status,
      version: r.version,
      createdBy: personOf(people, r.createdById),
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
      reviewedBy: personOf(people, r.reviewedById),
      reviewedAt: r.reviewedAt,
      reviewRemarks: r.reviewRemarks,
      documentCount: counts.get(r.id) ?? 0,
      documents: docs.get(r.id) ?? [],
      canEdit: editable,
      canReview: reviewer && open && !own,
      reviewBlockedReason: reviewer && open && own ? "You created or last edited this record, so another reviewer must decide on it." : null,
    };
  });
}

async function checkEvent(eventId: string | undefined | null): Promise<{ id: string; name: string; organizer: string } | null> {
  if (!eventId) return null;
  const event = await prisma.event.findUnique({ where: { id: eventId }, select: { id: true, name: true, organizer: true } });
  if (!event) throw AppError.validation("The selected event does not exist", [{ path: ["eventId"], message: "The selected event does not exist" }]);
  return event;
}

async function loadRow(id: string): Promise<AchievementRow> {
  const row = await prisma.achievement.findUnique({ where: { id }, include });
  if (!row) throw AppError.notFound("Achievement not found");
  return row;
}

type Creation = Omit<AchievementCreateInput, "studentId" | "awardDetails"> & { awardDetails?: string };

function createData(input: Creation, event: { id: string; name: string; organizer: string } | null) {
  return {
    title: input.title,
    category: input.category,
    description: input.description,
    eventId: event?.id,
    eventName: input.eventName ?? event?.name,
    organizer: input.organizer ?? event?.organizer,
    achievementDate: input.achievementDate,
    level: input.level,
    position: input.position,
    awardDetails: input.awardDetails,
    isTeam: input.isTeam,
    teamMembers: input.isTeam ? input.teamMembers : [],
    links: input.links,
  };
}

/** A student submits their own achievement. It always starts as pending verification; a student has no way to approve it. */
export async function submitAchievement(actor: Actor, input: AchievementSubmitInput): Promise<AchievementView> {
  const studentId = actor.userId;
  const { scoped } = await authorizeForStudent(actor, "CREATE", "achievement:submit", studentId);
  if (!scoped.studentId) throw AppError.forbidden();
  const event = await checkEvent(input.eventId);
  const id = await prisma.$transaction(async (tx) => {
    const row = await tx.achievement.create({
      data: { ...createData(input, event), studentId, source: "STUDENT", status: "PENDING_VERIFICATION", createdById: actor.userId },
      select: { id: true },
    });
    await tx.achievementVerificationEvent.create({ data: { achievementId: row.id, action: "SUBMITTED", toStatus: "PENDING_VERIFICATION", actorId: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ACHIEVEMENT_SUBMITTED",
      targetType: "EVENTS",
      targetId: row.id,
      targetLabel: input.title,
      summary: "Achievement submitted",
      changes: { studentId, category: input.category, level: input.level },
    });
    return row.id;
  });
  return getAchievement(actor, id);
}

/**
 * Staff record an achievement directly. When the creator also holds verification rights over the student the record is
 * approved on creation (and says so in its history); otherwise it waits for a reviewer, who cannot be the creator.
 */
export async function createAchievement(actor: Actor, input: AchievementCreateInput): Promise<AchievementView> {
  const { scoped, resource } = await authorizeForStudent(actor, "CREATE", "achievement:write", input.studentId);
  if (scoped.studentId) throw AppError.forbidden();
  const actions = await moduleActions(actor);
  const approved = canVerifyFor(scoped, resource, actions);
  const event = await checkEvent(input.eventId);
  const status = approved ? "APPROVED" : "PENDING_VERIFICATION";
  const id = await prisma.$transaction(async (tx) => {
    const row = await tx.achievement.create({
      data: {
        ...createData(input, event),
        studentId: input.studentId,
        source: "STAFF",
        status,
        createdById: actor.userId,
        ...(approved ? { reviewedById: actor.userId, reviewedAt: new Date() } : {}),
      },
      select: { id: true },
    });
    await tx.achievementVerificationEvent.create({
      data: { achievementId: row.id, action: "CREATED_BY_STAFF", toStatus: status, actorId: actor.userId, remarks: approved ? "Recorded and verified by staff" : null },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ACHIEVEMENT_CREATED",
      targetType: "EVENTS",
      targetId: row.id,
      targetLabel: input.title,
      summary: "Achievement recorded by staff",
      changes: { studentId: input.studentId, category: input.category, level: input.level, status },
    });
    return row.id;
  });
  return getAchievement(actor, id);
}

const same = (a: unknown, b: unknown) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : JSON.stringify(a ?? null) === JSON.stringify(b ?? null));

const snapshotOf = (row: AchievementRow) =>
  Object.fromEntries([...EDITABLE.map((k) => [k, row[k] instanceof Date ? (row[k] as Date).toISOString() : row[k]]), ["status", row.status]]);

/** Authorizes an edit-type action and returns the loaded record. Owners act through `achievement:submit`, staff through `achievement:write`. */
async function authorizeEdit(actor: Actor, id: string) {
  const row = await loadRow(id);
  const isOwner = actor.roles.includes("STUDENT") && actor.userId === row.studentId;
  if (isOwner) {
    if (row.source !== "STUDENT") throw AppError.forbidden("Records created by staff can only be changed by staff");
    const { scoped } = await authorizeForStudent(actor, "CREATE", "achievement:submit", row.studentId);
    return { row, scoped, owner: true };
  }
  const { scoped } = await authorizeForStudent(actor, "EDIT", "achievement:write", row.studentId);
  return { row, scoped, owner: false };
}

const notEditable = (status: AchievementRow["status"]) =>
  AppError.validation(status === "UNDER_REVIEW" ? "A record under review cannot be edited" : "A rejected record cannot be edited. Submit a new achievement instead.");

/**
 * Edits keep the previous version as a revision. Approved records are never changed silently: an edit sends the record
 * back to review, and a correction-requested record is resubmitted by the same save.
 */
export async function updateAchievement(actor: Actor, id: string, input: AchievementUpdateInput): Promise<AchievementView> {
  const { row, owner } = await authorizeEdit(actor, id);
  const transition = afterEdit(row.status);
  if (!transition) throw notEditable(row.status);
  if (owner && input.awardDetails !== undefined) throw AppError.forbidden("Award details are recorded by staff");
  const event = input.eventId !== undefined ? await checkEvent(input.eventId) : null;

  const next: Partial<Record<(typeof EDITABLE)[number], unknown>> = { ...input };
  if (input.eventId) {
    next.eventName ??= row.eventName ?? event?.name;
    next.organizer ??= row.organizer ?? event?.organizer;
  }
  const isTeam = input.isTeam ?? row.isTeam;
  if (!isTeam) next.teamMembers = [];
  else if (input.teamMembers !== undefined) next.teamMembers = input.teamMembers;
  if (!isTeam && input.teamMembers?.length) throw AppError.validation("Team members apply only to team achievements", [{ path: ["teamMembers"], message: "Team members apply only to team achievements" }]);

  const changed = EDITABLE.filter((k) => next[k] !== undefined && !same(next[k], row[k]));
  if (!changed.length) return getAchievement(actor, id);

  const action = transition.action;
  await prisma.$transaction(async (tx) => {
    await tx.achievementRevision.create({ data: { achievementId: id, version: row.version, snapshot: snapshotOf(row), changedById: actor.userId } });
    const updated = await tx.achievement.updateMany({
      where: { id, status: row.status },
      data: { ...Object.fromEntries(changed.map((k) => [k, next[k]])), status: transition.to, version: { increment: 1 }, updatedById: actor.userId },
    });
    // The record changed status between loading and saving (e.g. a reviewer started the review).
    if (updated.count !== 1) throw AppError.conflict("This record was just updated. Reload it and try again.");
    await tx.achievementVerificationEvent.create({ data: { achievementId: id, action, fromStatus: row.status, toStatus: transition.to, actorId: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: action === "RESUBMITTED" ? "ACHIEVEMENT_RESUBMITTED" : "ACHIEVEMENT_UPDATED",
      targetType: "EVENTS",
      targetId: id,
      targetLabel: row.title,
      summary: action === "RESUBMITTED" ? "Achievement resubmitted" : action === "REOPENED" ? "Approved achievement edited and sent for re-verification" : "Achievement updated",
      changes: { studentId: row.studentId, fields: changed, from: row.status, to: transition.to },
    });
  });
  return getAchievement(actor, id);
}

/** Sends a correction-requested record back for review without changing its fields (e.g. after uploading the missing certificate). */
export async function resubmitAchievement(actor: Actor, id: string): Promise<AchievementView> {
  const { row } = await authorizeEdit(actor, id);
  if (row.status !== "CORRECTION_REQUESTED") throw AppError.validation("Only records with a correction request can be resubmitted");
  await prisma.$transaction(async (tx) => {
    const updated = await tx.achievement.updateMany({ where: { id, status: "CORRECTION_REQUESTED" }, data: { status: "PENDING_VERIFICATION", updatedById: actor.userId } });
    if (updated.count !== 1) throw AppError.conflict("This record was just updated. Reload it and try again.");
    await tx.achievementVerificationEvent.create({ data: { achievementId: id, action: "RESUBMITTED", fromStatus: "CORRECTION_REQUESTED", toStatus: "PENDING_VERIFICATION", actorId: actor.userId } });
    await recordAudit(tx, { actor: auditActor(actor), action: "ACHIEVEMENT_RESUBMITTED", targetType: "EVENTS", targetId: id, targetLabel: row.title, summary: "Achievement resubmitted", changes: { studentId: row.studentId } });
  });
  return getAchievement(actor, id);
}

/** Loads one record the actor may see. Records they may not see are reported as not found so their existence is not revealed. */
async function loadVisible(actor: Actor, id: string) {
  const row = await loadRow(id);
  const { scoped, resource } = await authorizeForStudent(actor, "VIEW", "achievement:read", row.studentId);
  const ctx = await viewContext(actor, scoped);
  const privileged = seesUnapproved(scoped, resource, ctx.actions) || row.createdById === actor.userId;
  if (row.status !== "APPROVED" && !privileged) throw AppError.notFound("Achievement not found");
  return { row, ctx, privileged };
}

export async function getAchievement(actor: Actor, id: string): Promise<AchievementView> {
  const { row, ctx } = await loadVisible(actor, id);
  return (await toAchievementViews([row], ctx, { withDocuments: true }))[0];
}

export interface AchievementHistory {
  events: VerificationEventView[];
  revisions: RevisionView[];
}

/** Verification decisions and earlier versions. Only available to those who may see the record while it is unverified. */
export async function getAchievementHistory(actor: Actor, id: string): Promise<AchievementHistory> {
  const { privileged } = await loadVisible(actor, id);
  if (!privileged) throw AppError.forbidden();
  const [events, revisions] = await Promise.all([
    prisma.achievementVerificationEvent.findMany({ where: { achievementId: id }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] }),
    prisma.achievementRevision.findMany({ where: { achievementId: id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] }),
  ]);
  const people = await personMap([...events.map((e) => e.actorId), ...revisions.map((r) => r.changedById)]);
  return {
    events: events.map((e) => ({ id: e.id, action: e.action, fromStatus: e.fromStatus, toStatus: e.toStatus, remarks: e.remarks, actor: personOf(people, e.actorId), createdAt: e.createdAt })),
    revisions: revisions.map((r) => ({
      id: r.id,
      version: r.version,
      createdAt: r.createdAt,
      changedBy: personOf(people, r.changedById),
      snapshot: r.snapshot && typeof r.snapshot === "object" && !Array.isArray(r.snapshot) ? { ...r.snapshot } : {},
    })),
  };
}

/** Filters shared by the record list, the queue and the student profile. */
export function achievementFilters(q: Partial<AchievementListQuery>): Prisma.AchievementWhereInput {
  const range = q.academicYear ? academicYearRange(q.academicYear) : null;
  const studentFilter: Prisma.StudentProfileWhereInput[] = [];
  if (q.departmentId) studentFilter.push({ user: { profile: { departmentId: q.departmentId } } });
  if (q.admissionYear) studentFilter.push({ admissionYear: q.admissionYear });
  const search = q.q ? [{ title: { contains: q.q, mode: "insensitive" as const } }, { eventName: { contains: q.q, mode: "insensitive" as const } }, { student: studentSearch(q.q) }] : null;
  return {
    ...(q.studentId ? { studentId: q.studentId } : {}),
    ...(q.category ? { category: q.category } : {}),
    ...(q.level ? { level: q.level } : {}),
    ...(q.status ? { status: q.status } : {}),
    ...(q.source ? { source: q.source } : {}),
    ...(q.eventCategory ? { event: { category: q.eventCategory } } : {}),
    ...(range ? { achievementDate: { gte: range.gte, lt: range.lt } } : {}),
    ...(studentFilter.length ? { student: { AND: studentFilter } } : {}),
    ...(search ? { OR: search } : {}),
  };
}

export async function listAchievements(actor: Actor, query: AchievementListQuery): Promise<Paged<AchievementView>> {
  const scoped = await authorizeList(actor);
  if (query.studentId) await authorizeForStudent(actor, "VIEW", "achievement:read", query.studentId);
  const ctx = await viewContext(actor, scoped);
  const where: Prisma.AchievementWhereInput = { ...achievementFilters(query), ...achievementVisibility(scoped, ctx.actions) };
  const total = await prisma.achievement.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total ? await prisma.achievement.findMany({ where, include, orderBy: [{ achievementDate: "desc" }, { createdAt: "desc" }, { id: "asc" }], skip: (page - 1) * query.pageSize, take: query.pageSize }) : [];
  return pageOf(await toAchievementViews(rows, ctx), total, page, query.pageSize);
}
