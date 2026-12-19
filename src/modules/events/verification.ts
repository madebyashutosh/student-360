import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { and, clampPage, pageOf, studentWhere } from "@/modules/mentoring";
import { achievementFilters, getAchievement, include, toAchievementViews, viewContext } from "./achievements";
import type { QueueQuery, ReviewInput } from "./schemas";
import { auditActor, authorizeForStudent, authorizeList, canVerifyFor, moduleActions } from "./scope";
import { VERIFICATION_STATUS_LABELS, decide, isOwnRecord, type AchievementView, type Paged } from "./shared";

const AUDIT_ACTION = {
  REVIEW_STARTED: "ACHIEVEMENT_REVIEW_STARTED",
  APPROVED: "ACHIEVEMENT_APPROVED",
  REJECTED: "ACHIEVEMENT_REJECTED",
  CORRECTION_REQUESTED: "ACHIEVEMENT_CORRECTION_REQUESTED",
} as const;

/**
 * Records a verification decision. The reviewer needs the events module's APPROVE action and a verify grant that
 * reaches the student, may not decide on a record they created or last edited, and can only act on records that are
 * waiting for review. The status change is conditional on the status that was read, so two reviewers cannot both decide.
 */
export async function reviewAchievement(actor: Actor, id: string, input: ReviewInput): Promise<AchievementView> {
  const row = await prisma.achievement.findUnique({ where: { id }, select: { id: true, title: true, studentId: true, status: true, createdById: true, updatedById: true } });
  if (!row) throw AppError.notFound("Achievement not found");
  const { scoped, resource } = await authorizeForStudent(actor, "APPROVE", "achievement:verify", row.studentId);
  if (!canVerifyFor(scoped, resource, await moduleActions(actor))) throw AppError.forbidden();
  if (isOwnRecord(actor.userId, row)) throw AppError.forbidden("You created or last edited this record, so another reviewer must decide on it");

  const transition = decide(row.status, input.decision);
  if (!transition) throw AppError.conflict(`This record is ${VERIFICATION_STATUS_LABELS[row.status].toLowerCase()} and cannot be ${input.decision === "START_REVIEW" ? "moved to review" : "decided"} now`);
  const remarks = input.remarks || null;
  const decided = input.decision !== "START_REVIEW";

  await prisma.$transaction(async (tx) => {
    const updated = await tx.achievement.updateMany({
      where: { id, status: row.status },
      data: { status: transition.to, ...(decided ? { reviewedById: actor.userId, reviewedAt: new Date(), reviewRemarks: remarks } : {}) },
    });
    if (updated.count !== 1) throw AppError.conflict("Another reviewer has just updated this record. Reload it to see the latest status.");
    await tx.achievementVerificationEvent.create({ data: { achievementId: id, action: transition.action, fromStatus: row.status, toStatus: transition.to, remarks, actorId: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: AUDIT_ACTION[transition.action as keyof typeof AUDIT_ACTION],
      targetType: "EVENTS",
      targetId: id,
      targetLabel: row.title,
      summary: `Achievement ${transition.action === "REVIEW_STARTED" ? "review started" : VERIFICATION_STATUS_LABELS[transition.to].toLowerCase()}`,
      changes: { studentId: row.studentId, from: row.status, to: transition.to, remarks },
    });
  });
  return getAchievement(actor, id);
}

/** `open` is the work still to do (pending and under review); `decided` is the record of earlier decisions, newest first. */
export async function listVerificationQueue(actor: Actor, query: QueueQuery): Promise<Paged<AchievementView>> {
  const scoped = await authorizeList(actor, "achievement:verify", "APPROVE");
  const view = query.view;
  const ctx = await viewContext(actor, scoped);
  const statusClause: Prisma.AchievementWhereInput =
    view === "open"
      ? { status: query.status && ["PENDING_VERIFICATION", "UNDER_REVIEW"].includes(query.status) ? query.status : { in: ["PENDING_VERIFICATION", "UNDER_REVIEW"] } }
      : { reviewedById: { not: null }, status: query.status && ["APPROVED", "REJECTED", "CORRECTION_REQUESTED"].includes(query.status) ? query.status : { in: ["APPROVED", "REJECTED", "CORRECTION_REQUESTED"] } };
  // The status filter is already folded into `statusClause`.
  const where = and<Prisma.AchievementWhereInput>(achievementFilters({ ...query, status: undefined }), statusClause, { student: studentWhere(scoped, "achievement:verify") });
  const total = await prisma.achievement.count({ where });
  const page = clampPage(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.achievement.findMany({
        where,
        include,
        orderBy: view === "open" ? [{ updatedAt: "asc" }, { id: "asc" }] : [{ reviewedAt: "desc" }, { id: "asc" }],
        skip: (page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return pageOf(await toAchievementViews(rows, ctx), total, page, query.pageSize);
}

/** Counts shown on the queue tabs and the overview. */
export async function countOpenReviews(actor: Actor): Promise<number> {
  const scoped = await authorizeList(actor, "achievement:verify", "APPROVE");
  return prisma.achievement.count({ where: and<Prisma.AchievementWhereInput>({ status: { in: ["PENDING_VERIFICATION", "UNDER_REVIEW"] } }, { student: studentWhere(scoped, "achievement:verify") }) });
}
