import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, type ModuleAction } from "@/modules/access";
import { and, holdsPermission, studentResource, studentWhere, withMentoringScope } from "@/modules/mentoring";
import { MODULE, type RecognitionCapabilities } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

/**
 * Module permission (which actions the role holds) and scope grant (which students) must both pass. Mentors reach
 * their assigned students, so the scope is resolved through the active mentor assignments.
 */
export async function authorizeForStudent(actor: Actor, action: ModuleAction, permission: Permission, studentId: string): Promise<{ scoped: Actor; resource: Resource }> {
  await authorizeModule(actor, MODULE, action);
  const [scoped, resource] = await Promise.all([withMentoringScope(actor), studentResource(studentId)]);
  if (!can(scoped, permission, resource)) throw AppError.forbidden();
  return { scoped, resource };
}

/** List-level gate: the module action plus holding the permission at all. Rows are narrowed with `readScope`. */
export async function authorizeList(actor: Actor, permission: Permission = "recognition:read", action: ModuleAction = "VIEW"): Promise<Actor> {
  await authorizeModule(actor, MODULE, action);
  const scoped = await withMentoringScope(actor);
  if (!holdsPermission(scoped, permission)) throw AppError.forbidden();
  return scoped;
}

export interface ModuleActions {
  create: boolean;
  edit: boolean;
  delete: boolean;
  manage: boolean;
}

export async function moduleActions(actor: Actor): Promise<ModuleActions> {
  const [create, edit, del, manage] = await Promise.all([
    canAccessModule(actor, MODULE, "CREATE"),
    canAccessModule(actor, MODULE, "EDIT"),
    canAccessModule(actor, MODULE, "DELETE"),
    canAccessModule(actor, MODULE, "MANAGE"),
  ]);
  return { create, edit, delete: del, manage };
}

/** Whether withdrawn records are visible: only to people who can record recognition. Students see active records only. */
export const seesWithdrawn = (scoped: Actor) => holdsPermission(scoped, "recognition:write");

/** Rows the actor may read, as a Prisma filter on StudentRecognition. */
export const readScope = (scoped: Actor): Prisma.StudentRecognitionWhereInput =>
  and<Prisma.StudentRecognitionWhereInput>({ student: studentWhere(scoped, "recognition:read") }, seesWithdrawn(scoped) ? undefined : { status: "ACTIVE" });

export const canWriteFor = (scoped: Actor, resource: Resource, actions: ModuleActions) => actions.edit && can(scoped, "recognition:write", resource);

export async function getCapabilities(actor: Actor): Promise<RecognitionCapabilities> {
  const scoped = await withMentoringScope(actor);
  const actions = await moduleActions(actor);
  return {
    student: actor.roles.includes("STUDENT"),
    read: holdsPermission(scoped, "recognition:read"),
    record: actions.create && holdsPermission(scoped, "recognition:write"),
    configure: actions.manage && holdsPermission(scoped, "recognition:configure"),
  };
}

export { and, studentWhere };
