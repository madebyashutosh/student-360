import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, withStudentIdentity, type ModuleAction } from "@/modules/access";
import { MODULE } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });
export const actorLabel = (actor: Actor) => actor.name ?? actor.email ?? actor.userId;

/**
 * Module permission (what the role may do at all) and scope grant (which records) must both pass.
 * An empty resource is a list-level check; callers narrow rows with `departmentScope`.
 */
export async function authorizeAttendance(
  actor: Actor,
  action: ModuleAction,
  permission: Permission,
  resource: Resource = {},
): Promise<void> {
  await authorizeModule(actor, MODULE, action);
  const listLevel = Object.values(resource).every((v) => v === undefined);
  const allowed = listLevel
    ? actor.roles.some((role) => ROLE_GRANTS[role].some((g) => g.permission === permission))
    : can(withStudentIdentity(actor), permission, resource);
  if (!allowed) throw AppError.forbidden();
}

/** Department ids the actor's grants for `permission` reach; undefined when unrestricted. */
export function departmentScope(actor: Actor, permission: Permission): string[] | undefined {
  const grants = actor.roles.flatMap((role) => ROLE_GRANTS[role]).filter((g) => g.permission === permission);
  if (grants.some((g) => g.scope === "all")) return undefined;
  return grants.some((g) => g.scope === "department") ? (actor.departmentIds ?? []) : [];
}

/** Administrators (an "all" write grant) need no subject assignment; everyone else does. */
export const hasUnrestrictedWrite = (actor: Actor): boolean =>
  actor.roles.some((role) => ROLE_GRANTS[role].some((g) => g.permission === "attendance:write" && g.scope === "all"));

export interface SessionScope {
  subjectId: string;
  departmentId: string;
  divisionId: string;
  academicYear: string;
}

/**
 * Whether the actor may mark or correct attendance for this subject and division.
 * Needs the module action, a write grant covering the subject's department, and, unless unrestricted,
 * an assignment of the subject to the actor for this division and academic year.
 */
export async function authorizeSessionWrite(actor: Actor, action: ModuleAction, scope: SessionScope): Promise<void> {
  await authorizeAttendance(actor, action, "attendance:write", { departmentId: scope.departmentId });
  if (hasUnrestrictedWrite(actor)) return;
  const assignment = await prisma.facultySubjectAssignment.findFirst({
    where: { facultyId: actor.userId, subjectId: scope.subjectId, divisionId: scope.divisionId, academicYear: scope.academicYear },
    select: { id: true },
  });
  if (!assignment) throw AppError.forbidden("You are not assigned to this subject and division");
}

export async function studentResource(studentId: string): Promise<Resource> {
  const student = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: { userId: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) throw AppError.notFound("Student not found");
  return { studentId: student.userId, departmentId: student.user.profile?.departmentId ?? undefined };
}

export async function authorizeStudentAttendance(actor: Actor, studentId: string, action: ModuleAction): Promise<Resource> {
  const resource = await studentResource(studentId);
  await authorizeAttendance(actor, action, "attendance:read", resource);
  return resource;
}
