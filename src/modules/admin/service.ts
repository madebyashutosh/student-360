import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "@/modules/access";
import { listRecentAudit, type AuditEntryView } from "@/modules/audit";

export interface AdminOverview {
  users: { total: number; active: number; pending: number; disabled: number } | null;
  modules: { total: number; enabled: number } | null;
  activity: AuditEntryView[] | null;
  changes: AuditEntryView[] | null;
  can: { addUser: boolean; manageUsers: boolean; manageModules: boolean; auditLogs: boolean };
}

/** Each section is filled only when the actor holds access to its source module. */
export async function getAdminOverview(actor: Actor): Promise<AdminOverview> {
  const [viewUsers, createUser, viewModules, viewAudit] = await Promise.all([
    canAccessModule(actor, "user-management", "VIEW"),
    canAccessModule(actor, "user-management", "CREATE"),
    canAccessModule(actor, "module-management", "VIEW"),
    canAccessModule(actor, "audit-logs", "VIEW"),
  ]);

  const [statusCounts, moduleCounts, activity, changes] = await Promise.all([
    viewUsers ? prisma.userProfile.groupBy({ by: ["status"], _count: { _all: true } }) : null,
    viewModules
      ? Promise.all([prisma.appModule.count(), prisma.appModule.count({ where: { enabled: true } })])
      : null,
    viewAudit ? listRecentAudit(actor, "activity") : null,
    viewAudit ? listRecentAudit(actor, "changes") : null,
  ]);

  const count = (...statuses: string[]) =>
    statusCounts?.filter((s) => statuses.includes(s.status)).reduce((n, s) => n + s._count._all, 0) ?? 0;

  return {
    users: statusCounts
      ? {
          total: count("ACTIVE", "INVITED", "PENDING_ACTIVATION", "SUSPENDED", "DEACTIVATED"),
          active: count("ACTIVE"),
          pending: count("INVITED", "PENDING_ACTIVATION"),
          disabled: count("SUSPENDED", "DEACTIVATED"),
        }
      : null,
    modules: moduleCounts ? { total: moduleCounts[0], enabled: moduleCounts[1] } : null,
    activity,
    changes,
    can: { addUser: createUser, manageUsers: viewUsers, manageModules: viewModules, auditLogs: viewAudit },
  };
}
