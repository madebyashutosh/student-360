import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { paginationSchema } from "@/lib/validation/common";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access/service";
import { AUDIT_ACTIONS, pageWindow, type AuditEntryView, type PageWindow } from "./shared";

export const auditQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  targetType: z.enum(["USER", "STUDENT", "MODULE", "ROLE", "SUBJECT", "EXAMINATION", "GRADING_SCHEME", "STRUCTURE", "ATTENDANCE", "SCHEDULE", "MENTORING", "EVENTS", "PLACEMENTS", "RECOGNITION", "CONDUCT"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  order: z.enum(["desc", "asc"]).default("desc"),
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

/**
 * Read-only, administrator-only history, paginated in the database. Ordering is
 * (createdAt, id) so entries sharing a timestamp never repeat or vanish across pages.
 * A page beyond the end is clamped to the last page; `paging` carries the effective numbers.
 */
export async function listAuditLogs(
  actor: Actor,
  query: AuditQuery,
): Promise<{ items: AuditEntryView[]; total: number; paging: PageWindow }> {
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
  const total = await prisma.auditLog.count({ where });
  const paging = pageWindow(total, query.page, query.pageSize);
  const items = total
    ? await prisma.auditLog.findMany({
        where,
        select,
        orderBy: [{ createdAt: query.order }, { id: query.order }],
        skip: (paging.page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];
  return { items, total, paging };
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
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}

/**
 * Entries about one target limited to a whitelist of actions. No permission check here: the caller
 * (a domain service) has already authorized access to the target and decides what the viewer may see.
 */
export async function listAuditForTarget(
  targetId: string,
  actions: readonly string[],
  limit = 100,
): Promise<AuditEntryView[]> {
  return prisma.auditLog.findMany({
    where: { targetId, action: { in: [...actions] } },
    select,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}
