import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { paginationSchema } from "@/lib/validation/common";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access/service";
import { AUDIT_ACTIONS, type AuditEntryView } from "./shared";

export const auditQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  targetType: z.enum(["USER", "MODULE", "ROLE"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export type AuditQuery = z.infer<typeof auditQuerySchema>;

const select = {
  id: true,
  action: true,
  actorId: true,
  actorLabel: true,
  targetType: true,
  targetId: true,
  targetLabel: true,
  summary: true,
  changes: true,
  createdAt: true,
} as const;

/** Read-only, administrator-only history. */
export async function listAuditLogs(
  actor: Actor,
  query: AuditQuery,
): Promise<{ items: AuditEntryView[]; total: number }> {
  await authorizeModule(actor, "audit-logs", "VIEW");
  const where = {
    ...(query.action ? { action: query.action } : {}),
    ...(query.targetType ? { targetType: query.targetType } : {}),
    ...(query.from || query.to ? { createdAt: { gte: query.from, lte: query.to } } : {}),
    ...(query.q
      ? {
          OR: [
            { summary: { contains: query.q, mode: "insensitive" as const } },
            { actorLabel: { contains: query.q, mode: "insensitive" as const } },
            { targetLabel: { contains: query.q, mode: "insensitive" as const } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.auditLog.count({ where }),
  ]);
  return { items, total };
}

/** Latest entries, optionally split between sign-ins and administrative changes. */
export async function listRecentAudit(
  actor: Actor,
  kind: "activity" | "changes",
  limit = 8,
): Promise<AuditEntryView[]> {
  await authorizeModule(actor, "audit-logs", "VIEW");
  const logins = ["USER_LOGIN", "USER_PASSWORD_SET"];
  return prisma.auditLog.findMany({
    where: { action: kind === "activity" ? { in: logins } : { notIn: logins } },
    select,
    orderBy: { createdAt: "desc" },
    take: limit,
  });
}
