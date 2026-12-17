import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, ROLES } from "@/modules/access";
import { bucketByMonth, trendStart, type MonthBucket } from "./overview-calc";
import { listUserHistory } from "./service";
import type { Role } from "./shared";

const MODULE = "user-management";
/** Prisma form of `isIncompleteProfile` (shared.ts). */
const INCOMPLETE_PROFILE_WHERE: Prisma.UserWhereInput = {
  OR: [
    { roles: { none: {} } },
    { roles: { none: { role: "ADMINISTRATOR" } }, OR: [{ profile: { is: null } }, { profile: { departmentId: null } }] },
  ],
};
const TREND_MONTHS = 6;
const ACTIVITY_LIMIT = 6;

export interface UserOverview {
  total: number;
  status: { active: number; pending: number; inactive: number; suspended: number };
  /** Accounts holding each role; an account with several roles is counted under each. */
  roles: { role: Role; count: number }[];
  students: { accounts: number; linked: number };
  /** Accounts with no role, or (other than administrators) no department. */
  incompleteProfiles: number;
  trend: MonthBucket[];
  activity: Awaited<ReturnType<typeof listUserHistory>>;
}

export async function getUserOverview(actor: Actor): Promise<UserOverview> {
  await authorizeModule(actor, MODULE, "VIEW");
  const now = new Date();
  const [total, statusRows, roleRows, studentAccounts, linkedStudents, incompleteProfiles, recent, activity] = await Promise.all([
    prisma.user.count(),
    prisma.userProfile.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.userRole.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.user.count({ where: { roles: { some: { role: "STUDENT" } } } }),
    prisma.user.count({ where: { roles: { some: { role: "STUDENT" } }, studentProfile: { isNot: null } } }),
    prisma.user.count({ where: INCOMPLETE_PROFILE_WHERE }),
    prisma.user.findMany({ where: { createdAt: { gte: trendStart(now, TREND_MONTHS) } }, select: { createdAt: true } }),
    listUserHistory(actor, undefined, ACTIVITY_LIMIT),
  ]);

  const statusCount = (...names: string[]) => statusRows.filter((r) => names.includes(r.status)).reduce((n, r) => n + r._count._all, 0);
  const roleCount = new Map(roleRows.map((r) => [r.role, r._count._all]));

  return {
    total,
    status: {
      active: statusCount("ACTIVE"),
      pending: statusCount("INVITED", "PENDING_ACTIVATION"),
      inactive: statusCount("DEACTIVATED"),
      suspended: statusCount("SUSPENDED"),
    },
    roles: ROLES.map((role) => ({ role, count: roleCount.get(role) ?? 0 })),
    students: { accounts: studentAccounts, linked: linkedStudents },
    incompleteProfiles,
    trend: bucketByMonth(recent.map((u) => u.createdAt), now, TREND_MONTHS),
    activity,
  };
}
