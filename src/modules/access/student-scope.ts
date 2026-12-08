import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission } from "@/lib/permissions/types";
import { authorizeModule } from "./service";
import type { ModuleAction } from "./shared";

/**
 * Record-level access to student records. Module permissions (RolePermission) decide whether an
 * action is possible at all; the scope grants in `@/lib/permissions` decide which students it reaches.
 * Both must pass.
 */

/** Students identify themselves by user id; staff scope fields come from the actor. */
export function withStudentIdentity(actor: Actor): Actor {
  return actor.roles.includes("STUDENT") ? { ...actor, studentId: actor.userId } : actor;
}

async function resourceFor(studentId: string) {
  const student = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: { userId: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) throw AppError.notFound("Student not found");
  return { studentId: student.userId, departmentId: student.user.profile?.departmentId ?? undefined };
}

async function authorizeStudent(
  actor: Actor,
  studentId: string,
  action: ModuleAction,
  permission: Permission,
): Promise<void> {
  await authorizeModule(actor, "students", action);
  const resource = await resourceFor(studentId);
  if (!can(withStudentIdentity(actor), permission, resource)) throw AppError.forbidden();
}

export const authorizeStudentRead = (actor: Actor, studentId: string) =>
  authorizeStudent(actor, studentId, "VIEW", "student:read");

export const authorizeStudentWrite = (actor: Actor, studentId: string, action: ModuleAction = "EDIT") =>
  authorizeStudent(actor, studentId, action, "student:write");

/** Whether the actor may reach this student's guardian / emergency contacts (restricted: MANAGE, or the student). */
export async function canViewStudentContacts(actor: Actor, studentId: string): Promise<boolean> {
  if (actor.userId === studentId) return true;
  try {
    await authorizeStudent(actor, studentId, "MANAGE", "student:read");
    return true;
  } catch {
    return false;
  }
}

/** Prisma filter limiting User rows to the students the actor's grants for `permission` reach. Undefined = unrestricted. */
export function studentScopeFilter(actor: Actor, permission: Permission): Prisma.UserWhereInput | undefined {
  const scoped = withStudentIdentity(actor);
  const grants = scoped.roles.flatMap((role) => ROLE_GRANTS[role]).filter((g) => g.permission === permission);
  if (grants.some((g) => g.scope === "all")) return undefined;

  const clauses: Prisma.UserWhereInput[] = [];
  for (const { scope } of grants) {
    if (scope === "self") clauses.push({ id: scoped.userId });
    else if (scope === "department") clauses.push({ profile: { departmentId: { in: scoped.departmentIds ?? [] } } });
    else if (scope === "assigned") clauses.push({ id: { in: scoped.assignedStudentIds ?? [] } });
    // "batch" scope needs batch assignments, which do not exist yet: it reaches nothing.
  }
  return clauses.length ? { OR: clauses } : { id: { in: [] } };
}

/** Prisma filter limiting User rows to the students this actor may read. Undefined = unrestricted. */
export const studentReadFilter = (actor: Actor) => studentScopeFilter(actor, "student:read");
