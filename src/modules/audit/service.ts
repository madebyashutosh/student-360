import { z } from "zod";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { paginationSchema } from "@/lib/validation/common";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access/service";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Prisma } from "@/generated/prisma/client";
import { recordAudit } from "./record";
import { AUDIT_ACTIONS, AUDIT_RESTRICTED_TARGETS, AUDIT_TARGET_TYPES, pageWindow, type AuditEntryView, type PageWindow } from "./shared";

/** `YYYY-MM-DD` or an ISO timestamp; a date-only upper bound covers the whole day. */
const dateBound = (end: boolean) =>
  z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), "Not a valid date")
    .transform((v) => {
      const d = new Date(v);
      if (end && /^\d{4}-\d{2}-\d{2}$/.test(v)) d.setUTCHours(23, 59, 59, 999);
      return d;
    });

export const auditQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  action: z.enum(AUDIT_ACTIONS).optional(),
  /** The module the entry belongs to. */
  targetType: z.enum(AUDIT_TARGET_TYPES).optional(),
  /** Actor's id or (part of) their email. */
  actor: z.string().trim().max(100).optional(),
  /** Exact record reference. */
  targetId: z.string().trim().max(100).optional(),
  from: dateBound(false).optional(),
  to: dateBound(true).optional(),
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

/** Reach of the actor's `audit:read` grants: everything, only their departments' staff activity, or nothing. */
function auditReach(actor: Actor): "all" | "department" | "none" {
  const grants = actor.roles.flatMap((r) => ROLE_GRANTS[r]).filter((g) => g.permission === "audit:read");
  if (grants.some((g) => g.scope === "all")) return "all";
  return grants.some((g) => g.scope === "department") ? "department" : "none";
}

/**
 * Read-only history, paginated in the database. Needs the Audit Logs module permission and an `audit:read` grant (both
 * keys), so enabling the module for a role never reaches beyond the grant. A department-scoped viewer sees only actions
 * by users of their own departments, never account/access administration or conduct entries, and no change details.
 * Ordering is (createdAt, id) so entries sharing a timestamp never repeat or vanish across pages; a page beyond the end
 * is clamped to the last page. Every read is itself recorded (filter names only, never their values).
 */
export async function listAuditLogs(
  actor: Actor,
  query: AuditQuery,
): Promise<{ items: AuditEntryView[]; total: number; paging: PageWindow }> {
  await authorizeModule(actor, "audit-logs", "VIEW");
  const reach = auditReach(actor);
  if (reach === "none") throw AppError.forbidden();

  const clauses: Prisma.AuditLogWhereInput[] = [];
  if (reach === "department") {
    clauses.push({ actor: { profile: { departmentId: { in: actor.departmentIds ?? [] } } } });
    clauses.push({ targetType: { notIn: [...AUDIT_RESTRICTED_TARGETS] } });
  }
  if (query.action) clauses.push({ action: query.action });
  if (query.targetType) clauses.push({ targetType: query.targetType });
  if (query.targetId) clauses.push({ targetId: query.targetId });
  if (query.from || query.to) clauses.push({ createdAt: { gte: query.from, lte: query.to } });
  if (query.actor) clauses.push({ OR: [{ actorId: query.actor }, { actorLabel: { contains: query.actor, mode: "insensitive" } }] });
  if (query.q) {
    clauses.push({
      OR: [
        { summary: { contains: query.q, mode: "insensitive" } },
        { actorLabel: { contains: query.q, mode: "insensitive" } },
        { targetLabel: { contains: query.q, mode: "insensitive" } },
      ],
    });
  }
  const where: Prisma.AuditLogWhereInput = { AND: clauses };

  const total = await prisma.auditLog.count({ where });
  const paging = pageWindow(total, query.page, query.pageSize);
  const rows = total
    ? await prisma.auditLog.findMany({
        where,
        select,
        orderBy: [{ createdAt: query.order }, { id: query.order }],
        skip: (paging.page - 1) * query.pageSize,
        take: query.pageSize,
      })
    : [];

  const filters = (["q", "action", "targetType", "actor", "targetId", "from", "to"] as const).filter((k) => query[k] !== undefined);
  await prisma.$transaction((tx) =>
    recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: "AUDIT_LOG_VIEWED",
      targetType: "AUDIT",
      summary: `Viewed the audit log (page ${paging.page})`,
      changes: { filters, page: paging.page, results: rows.length },
    }),
  );
  return { items: reach === "department" ? rows.map((r) => ({ ...r, changes: null })) : rows, total, paging };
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
