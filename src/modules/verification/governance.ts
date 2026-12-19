import { prisma } from "@/lib/db/prisma";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Scope } from "@/lib/permissions/types";
import { can } from "@/lib/permissions";
import { authorizeModule, authorizeStudentRead, canAccessModule, getPermissionMatrix, withStudentIdentity, ROLES, ROLE_META, type Role } from "@/modules/access";
import { personMap, studentResource } from "@/modules/mentoring";
import {
  RECORD_SOURCE_LABELS,
  SELF_VERIFICATION_POLICY,
  VERIFICATION_MODULES,
  VERIFICATION_MODULE_KEYS,
  emptyCounts,
  fromAchievementStatus,
  fromPlacementStatus,
  type CommonVerificationStatus,
  type VerificationModuleKey,
} from "./shared";
import type { RecordSource } from "@/generated/prisma/enums";

const VERIFY_PERMISSION: Record<VerificationModuleKey, Permission> = { events: "achievement:verify", placements: "placement:verify" };
const MODULE_KEY: Record<VerificationModuleKey, string> = { events: "events", placements: "placements" };

export interface RecordProvenance {
  source: RecordSource;
  sourceLabel: string;
  createdBy: string | null;
  createdAt: Date;
  updatedBy: string | null;
  updatedAt: Date;
}

export interface StudentVerificationSummary {
  module: VerificationModuleKey;
  label: string;
  counts: Record<CommonVerificationStatus, number>;
}

/** Statuses only, in the common vocabulary, for the modules the viewer is entitled to see for this student. */
async function studentVerificationSummary(studentId: string, modules: readonly VerificationModuleKey[]): Promise<StudentVerificationSummary[]> {
  const summary: StudentVerificationSummary[] = [];
  if (modules.includes("events")) {
    const counts = emptyCounts();
    for (const r of await prisma.achievement.groupBy({ by: ["status"], where: { studentId }, _count: { _all: true } })) counts[fromAchievementStatus(r.status)] += r._count._all;
    summary.push({ module: "events", label: VERIFICATION_MODULES.events.label, counts });
  }
  if (modules.includes("placements")) {
    const counts = emptyCounts();
    for (const r of await prisma.placementRecord.groupBy({ by: ["verificationStatus"], where: { studentId }, _count: { _all: true } })) counts[fromPlacementStatus(r.verificationStatus)] += r._count._all;
    summary.push({ module: "placements", label: VERIFICATION_MODULES.placements.label, counts });
  }
  return summary;
}

/**
 * Governance facts shown on a student profile, after the same access check as the profile itself. Provenance (who
 * created and last changed the record) goes only to staff. Verification statuses go to the student for their own
 * submissions and to staff only for modules they may verify for that student, so a profile never reveals that, say, a
 * placement exists to someone with no placement access. Reviewer remarks, audit entries and conduct are never included.
 */
export async function getRecordProvenance(actor: Actor, studentId: string): Promise<{ provenance: RecordProvenance | null; verification: StudentVerificationSummary[] }> {
  await authorizeStudentRead(actor, studentId);
  if (actor.userId === studentId && actor.roles.every((r) => r === "STUDENT")) {
    return { provenance: null, verification: await studentVerificationSummary(studentId, VERIFICATION_MODULE_KEYS) };
  }

  const scoped = withStudentIdentity(actor);
  const resource = await studentResource(studentId);
  const modules: VerificationModuleKey[] = [];
  for (const key of VERIFICATION_MODULE_KEYS) {
    if ((await canAccessModule(actor, MODULE_KEY[key], "APPROVE")) && can(scoped, VERIFY_PERMISSION[key], resource)) modules.push(key);
  }
  const verification = await studentVerificationSummary(studentId, modules);

  const row = await prisma.studentProfile.findUnique({ where: { userId: studentId }, select: { source: true, createdById: true, createdAt: true, updatedById: true, updatedAt: true } });
  if (!row) return { provenance: null, verification };
  const people = await personMap([row.createdById, row.updatedById]);
  return {
    provenance: {
      source: row.source,
      sourceLabel: RECORD_SOURCE_LABELS[row.source],
      createdBy: row.createdById ? (people.get(row.createdById)?.name ?? "Removed user") : null,
      createdAt: row.createdAt,
      updatedBy: row.updatedById ? (people.get(row.updatedById)?.name ?? "Removed user") : null,
      updatedAt: row.updatedAt,
    },
    verification,
  };
}

export interface GovernanceOverview {
  authorities: {
    module: VerificationModuleKey;
    label: string;
    /** Roles holding the verify grant in code, with the scope it reaches and whether the module's APPROVE action is currently enabled for them. */
    roles: { role: Role; roleLabel: string; scope: Scope; approveEnabled: boolean }[];
    selfVerificationAllowed: boolean;
    selfVerificationNote: string;
  }[];
  safeguards: string[];
}

/**
 * Read-only description of who can verify what. The authority itself lives in the code grant table and the module
 * APPROVE permission (both must pass), edited on the Access Control page; this view only reports it.
 */
export async function getGovernanceOverview(actor: Actor): Promise<GovernanceOverview> {
  await authorizeModule(actor, "module-management", "VIEW");
  const matrix = await getPermissionMatrix(actor);
  const authorities = VERIFICATION_MODULE_KEYS.map((module) => {
    const roles = ROLES.flatMap((role) =>
      ROLE_GRANTS[role]
        .filter((g) => g.permission === VERIFY_PERMISSION[module])
        .map((g) => ({ role, roleLabel: ROLE_META[role].label, scope: g.scope, approveEnabled: matrix.grants[role][MODULE_KEY[module]]?.includes("APPROVE") ?? false })),
    );
    const policy = SELF_VERIFICATION_POLICY[module];
    return { module, label: VERIFICATION_MODULES[module].label, roles, selfVerificationAllowed: policy.allowed, selfVerificationNote: policy.note };
  });
  return {
    authorities,
    safeguards: [
      "Two keys are always required: the module permission set on Access Control and the role's scope grant in code. Enabling a module action for a role never widens which students or cases it reaches.",
      "Administrator permissions are fixed, and core modules (Access Control, User Management, Audit Logs, Dashboard) cannot be disabled.",
      "Audit entries are append-only. No page or API edits or deletes them, and viewing the audit log is itself recorded.",
      "Conduct cases keep their case-level access rules and appear in no verification count or general audit view for department users.",
      "Verification decisions are conditional on the status that was read, so two reviewers cannot silently overwrite each other.",
    ],
  };
}
