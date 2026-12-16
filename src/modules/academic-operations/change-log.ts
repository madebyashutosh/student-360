import type { Prisma } from "@/generated/prisma/client";
import type { Actor } from "@/lib/permissions/types";
import { actorLabel } from "./scope";

/** Appends one row to a lecture's append-only change history. Call inside the transaction that makes the change. */
export async function logChange(tx: Prisma.TransactionClient, actor: Actor, data: Omit<Prisma.LectureChangeUncheckedCreateInput, "actorId" | "actorLabel">): Promise<void> {
  await tx.lectureChange.create({ data: { ...data, actorId: actor.userId, actorLabel: actorLabel(actor) } });
}
