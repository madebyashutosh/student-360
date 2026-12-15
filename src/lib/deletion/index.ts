import { createHash } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";

/**
 * Deletion-impact engine: explicit, auditable cascade definitions live in the owning modules; this file only
 * turns them into a preview, a staleness fingerprint and the checks a delete must pass. It never walks the
 * schema or deletes anything itself.
 */

export const DELETION_RESOURCE_TYPES = [
  "school",
  "department",
  "program",
  "section",
  "semester",
  "subject",
  "lecture_plan_version",
  "lecture_plan",
  "planned_session",
] as const;
export type DeletionResourceType = (typeof DELETION_RESOURCE_TYPES)[number];

export const CONFIRMATION_PHRASE = "DELETE";

/** Tables whose parent row is locked while a delete is validated (an allow-list: the name is spliced into SQL). */
type LockableTable =
  | "school"
  | "department"
  | "program"
  | "section"
  | "semester"
  | "subject"
  | "lecture_plan_version"
  | "subject_lecture_plan"
  | "planned_lecture_session";

/** Records of one kind that a delete removes. Ids make the count exact and let several paths to one row collapse. */
export interface CascadeGroup {
  resourceType: string;
  label: string;
  ids: readonly string[];
}

/** A restrictive dependency: the delete is refused while any exist. They are never reported as cascades. */
export interface DeletionBlocker {
  label: string;
  count: number;
}

export interface DeletionTarget {
  type: DeletionResourceType;
  id: string;
  name: string;
  cascade: CascadeGroup[];
  blockers: DeletionBlocker[];
}

export interface DeletionImpactRow {
  resourceType: string;
  label: string;
  count: number;
}

export interface DeletionPreview {
  resource: { type: DeletionResourceType; id: string; name: string };
  impact: DeletionImpactRow[];
  totalAffectedRecords: number;
  /** True when dependants would be deleted: the detailed confirmation applies. */
  requiresAcknowledgement: boolean;
  blockers: DeletionBlocker[];
  /** Fingerprint of the affected records. Sent back to prove the confirmation refers to this exact impact. */
  impactToken: string;
  confirmationPhrase: typeof CONFIRMATION_PHRASE;
}

export const deletionConfirmationSchema = z.object({
  acknowledged: z.literal(true, {
    error: "Acknowledge the consequences to continue",
  }),
  confirmation: z.literal(CONFIRMATION_PHRASE, {
    error: `Type ${CONFIRMATION_PHRASE} exactly to confirm`,
  }),
  impactToken: z.string().min(1),
});
export type DeletionConfirmation = z.infer<typeof deletionConfirmationSchema>;

/** Reads the optional confirmation body of a DELETE request. No body means no confirmation was given. */
export async function readDeletionConfirmation(
  request: Request,
): Promise<DeletionConfirmation | undefined> {
  const text = await request.text();
  if (!text.trim()) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw AppError.validation("Request body must be valid JSON");
  }
  const parsed = deletionConfirmationSchema.safeParse(body);
  if (!parsed.success)
    throw AppError.validation(
      "Invalid deletion confirmation",
      parsed.error.issues,
    );
  return parsed.data;
}

export const deletionTypeSchema = z.enum(DELETION_RESOURCE_TYPES);

/** Merges groups of the same resource type so a record reachable by several paths is counted once. */
export function summarizeImpact(
  cascade: readonly CascadeGroup[],
): DeletionImpactRow[] {
  const merged = new Map<string, { label: string; ids: Set<string> }>();
  for (const group of cascade) {
    const entry = merged.get(group.resourceType) ?? {
      label: group.label,
      ids: new Set<string>(),
    };
    for (const id of group.ids) entry.ids.add(id);
    merged.set(group.resourceType, entry);
  }
  return [...merged]
    .map(([resourceType, { label, ids }]) => ({
      resourceType,
      label,
      count: ids.size,
    }))
    .filter((row) => row.count > 0);
}

function fingerprint(target: DeletionTarget): string {
  const merged = new Map<string, Set<string>>();
  for (const group of target.cascade) {
    const ids = merged.get(group.resourceType) ?? new Set<string>();
    for (const id of group.ids) ids.add(id);
    merged.set(group.resourceType, ids);
  }
  const canonical = [...merged]
    .filter(([, ids]) => ids.size > 0)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([type, ids]) => [type, [...ids].sort()]);
  return createHash("sha256")
    .update(JSON.stringify([target.type, target.id, canonical]))
    .digest("hex");
}

export function buildDeletionPreview(target: DeletionTarget): DeletionPreview {
  const impact = summarizeImpact(target.cascade);
  const totalAffectedRecords = impact.reduce((sum, row) => sum + row.count, 0);
  return {
    resource: { type: target.type, id: target.id, name: target.name },
    impact,
    totalAffectedRecords,
    requiresAcknowledgement: totalAffectedRecords > 0,
    blockers: target.blockers.filter((b) => b.count > 0),
    impactToken: fingerprint(target),
    confirmationPhrase: CONFIRMATION_PHRASE,
  };
}

export type DeletionFailureReason = "CONFIRMATION_REQUIRED" | "IMPACT_CHANGED";

/** Details carried by a refused delete; `preview` is the current impact so the client can ask again. */
export interface DeletionFailureDetails {
  reason: DeletionFailureReason;
  preview?: DeletionPreview;
}

function refuse(
  message: string,
  reason: DeletionFailureReason,
  preview?: DeletionPreview,
): never {
  throw new AppError("CONFLICT", message, {
    reason,
    preview,
  } satisfies DeletionFailureDetails);
}

/**
 * Called inside the delete transaction with the impact recomputed there. Deleting something without
 * dependants needs no confirmation; otherwise the client's confirmation must match the current impact.
 */
export function assertDeletionConfirmed(
  target: DeletionTarget,
  confirmation: DeletionConfirmation | undefined,
): void {
  const preview = buildDeletionPreview(target);
  if (!preview.requiresAcknowledgement) return;
  if (!confirmation)
    refuse(
      "Deleting this record also deletes related records. Review the impact and confirm.",
      "CONFIRMATION_REQUIRED",
      preview,
    );
  const parsed = deletionConfirmationSchema.safeParse(confirmation);
  if (!parsed.success)
    throw AppError.validation(
      "Invalid deletion confirmation",
      parsed.error.issues,
    );
  if (parsed.data.impactToken !== preview.impactToken)
    refuse(
      "The affected records changed since the preview. Review the updated impact and confirm again.",
      "IMPACT_CHANGED",
      preview,
    );
}

/** What the audit trail keeps about a cascade: types and counts only, never record contents. */
export function cascadeAuditChanges(target: DeletionTarget): {
  cascade: Record<string, number>;
  totalAffectedRecords: number;
} {
  const impact = summarizeImpact(target.cascade);
  return {
    cascade: Object.fromEntries(impact.map((r) => [r.resourceType, r.count])),
    totalAffectedRecords: impact.reduce((s, r) => s + r.count, 0),
  };
}

/** Locks the parent row so dependants cannot be attached to it until the delete finishes. */
export async function lockRow(
  tx: Prisma.TransactionClient,
  table: LockableTable,
  id: string,
): Promise<void> {
  await tx.$queryRaw(
    Prisma.sql`SELECT id FROM ${Prisma.raw(`"${table}"`)} WHERE id = ${id}::uuid FOR UPDATE`,
  );
}

/**
 * Serializable, so a dependant added or removed between the impact check and the delete aborts the
 * transaction instead of being deleted unseen. The abort surfaces as a retryable conflict; nothing is deleted.
 */
export async function inDeletionTransaction<T>(
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  try {
    return await prisma.$transaction(fn, { isolationLevel: "Serializable" });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      (err.code === "P2034" ||
        (err.code === "P2010" && err.message.includes("40001")))
    ) {
      refuse(
        "Related records changed while deleting. Nothing was deleted; review the impact and try again.",
        "IMPACT_CHANGED",
      );
    }
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2025"
    ) {
      refuse(
        "This record was already deleted or changed. Nothing was deleted; review the impact and try again.",
        "IMPACT_CHANGED",
      );
    }
    throw err;
  }
}

/** Joins composite keys into the single string used as a record id. */
export const compositeId = (...parts: string[]) => parts.join(":");
