import type { Prisma } from "@/generated/prisma/client";
import type { AuditAction, AuditTargetType } from "./shared";

export interface AuditEntry {
  actor: { id: string; label?: string } | null;
  action: AuditAction;
  targetType: AuditTargetType;
  targetId?: string;
  targetLabel?: string;
  summary: string;
  /** Non-secret before/after values. Secret-looking keys are stripped defensively. */
  changes?: Record<string, unknown>;
}

const SECRET_KEY = /pass(word)?|token|secret|hash|credential/i;

function stripSecrets(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stripSecrets);
  if (value && typeof value === "object" && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !SECRET_KEY.test(key))
        .map(([key, v]) => [key, stripSecrets(v)]),
    );
  }
  return value;
}

/** Append an audit entry. Call inside the same transaction as the change it describes. */
export async function recordAudit(db: Prisma.TransactionClient, entry: AuditEntry): Promise<void> {
  await db.auditLog.create({
    data: {
      actorId: entry.actor?.id ?? null,
      actorLabel: entry.actor?.label ?? null,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId ?? null,
      targetLabel: entry.targetLabel ?? null,
      summary: entry.summary,
      changes: entry.changes ? (stripSecrets(entry.changes) as Prisma.InputJsonValue) : undefined,
    },
  });
}

export { stripSecrets };
