import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { getPlacement } from "./records";
import type { ReviewInput } from "./schemas";
import { auditActor, authorizeForStudent, authorizeList, canVerifyFor, moduleActions, studentWhere } from "./scope";
import { VERIFICATION_LABELS, decide, type PlacementView } from "./shared";

const AUDIT_ACTION = { VERIFIED: "PLACEMENT_VERIFIED", REJECTED: "PLACEMENT_REJECTED", CORRECTION_REQUESTED: "PLACEMENT_CORRECTION_REQUESTED" } as const;

/**
 * Records a verification decision. The reviewer needs the module's APPROVE action and a verify grant reaching the
 * student. The status change is conditional on the status that was read, so two reviewers cannot both decide.
 */
export async function reviewPlacement(actor: Actor, id: string, input: ReviewInput): Promise<PlacementView> {
  const row = await prisma.placementRecord.findUnique({ where: { id }, select: { id: true, studentId: true, companyName: true, designation: true, verificationStatus: true } });
  if (!row) throw AppError.notFound("Placement record not found");
  const { scoped, resource } = await authorizeForStudent(actor, "APPROVE", "placement:verify", row.studentId);
  if (!canVerifyFor(scoped, resource, await moduleActions(actor))) throw AppError.forbidden();

  const transition = decide(row.verificationStatus, input.decision);
  if (!transition) throw AppError.conflict(`This record is ${VERIFICATION_LABELS[row.verificationStatus].toLowerCase()} and cannot be reviewed now. It returns to review once it is edited.`);
  const remarks = input.remarks || null;

  await prisma.$transaction(async (tx) => {
    const updated = await tx.placementRecord.updateMany({
      where: { id, verificationStatus: row.verificationStatus },
      data: { verificationStatus: transition.to, reviewedById: actor.userId, reviewedAt: new Date(), reviewRemarks: remarks },
    });
    if (updated.count !== 1) throw AppError.conflict("Another reviewer has just updated this record. Reload it to see the latest status.");
    await tx.placementRecordEvent.create({ data: { placementId: id, action: transition.action, fromStatus: row.verificationStatus, toStatus: transition.to, remarks, actorId: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: AUDIT_ACTION[transition.action as keyof typeof AUDIT_ACTION],
      targetType: "PLACEMENTS",
      targetId: id,
      targetLabel: `${row.companyName} · ${row.designation}`,
      summary: `Placement record ${VERIFICATION_LABELS[transition.to].toLowerCase()}`,
      changes: { studentId: row.studentId, from: row.verificationStatus, to: transition.to, remarks },
    });
  });
  return getPlacement(actor, id);
}

/** Records waiting for a decision, within the reviewer's scope. */
export async function countPendingReviews(actor: Actor): Promise<number> {
  const scoped = await authorizeList(actor, "placement:verify", "APPROVE");
  return prisma.placementRecord.count({ where: { verificationStatus: "PENDING", student: studentWhere(scoped, "placement:verify") } });
}
