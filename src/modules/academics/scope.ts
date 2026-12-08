import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, withStudentIdentity, type ModuleAction } from "@/modules/access";

export const MODULE = "academics";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

/**
 * Module permission (what the role may do at all) and scope grant (which records) must both pass.
 * An empty resource is a list-level check: the actor needs the permission at some scope, and the
 * caller narrows the rows with `departmentScope`.
 */
export async function authorizeAcademics(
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

/** The student and department a record belongs to, for scope checks. Throws NOT_FOUND for unknown students. */
export async function studentResource(studentId: string): Promise<Resource> {
  const student = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: { userId: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) throw AppError.notFound("Student not found");
  return { studentId: student.userId, departmentId: student.user.profile?.departmentId ?? undefined };
}

export async function authorizeStudentAcademics(
  actor: Actor,
  studentId: string,
  action: ModuleAction,
  permission: Permission,
): Promise<Resource> {
  const resource = await studentResource(studentId);
  await authorizeAcademics(actor, action, permission, resource);
  return resource;
}
