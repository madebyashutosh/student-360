import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, withStudentIdentity, type ModuleAction } from "@/modules/access";
import { and, holdsPermission, studentResource, studentWhere } from "@/modules/mentoring";
import { MODULE, type PlacementCapabilities } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

/**
 * Module permission (which actions the role holds) and scope grant (which students) must both pass.
 * Returns the scope-resolved actor and the student resource so callers can run further checks.
 */
export async function authorizeForStudent(actor: Actor, action: ModuleAction, permission: Permission, studentId: string): Promise<{ scoped: Actor; resource: Resource }> {
  await authorizeModule(actor, MODULE, action);
  const scoped = withStudentIdentity(actor);
  const resource = await studentResource(studentId);
  if (!can(scoped, permission, resource)) throw AppError.forbidden();
  return { scoped, resource };
}

/** List-level gate: the module action plus holding the permission at all. Rows are narrowed with `studentWhere`. */
export async function authorizeList(actor: Actor, permission: Permission = "placement:read", action: ModuleAction = "VIEW"): Promise<Actor> {
  await authorizeModule(actor, MODULE, action);
  const scoped = withStudentIdentity(actor);
  if (!holdsPermission(scoped, permission)) throw AppError.forbidden();
  return scoped;
}

export interface ModuleActions {
  create: boolean;
  edit: boolean;
  delete: boolean;
  approve: boolean;
}

export async function moduleActions(actor: Actor): Promise<ModuleActions> {
  const [create, edit, del, approve] = await Promise.all([
    canAccessModule(actor, MODULE, "CREATE"),
    canAccessModule(actor, MODULE, "EDIT"),
    canAccessModule(actor, MODULE, "DELETE"),
    canAccessModule(actor, MODULE, "APPROVE"),
  ]);
  return { create, edit, delete: del, approve };
}

/** Rows the actor may read, as a Prisma filter on PlacementRecord. */
export const readScope = (scoped: Actor): Prisma.PlacementRecordWhereInput => ({ student: studentWhere(scoped, "placement:read") });

export const canSeeConfidential = (scoped: Actor, resource: Resource) => can(scoped, "placement:confidential", resource);
export const canWriteFor = (scoped: Actor, resource: Resource, actions: ModuleActions) => actions.edit && can(scoped, "placement:write", resource);
export const canVerifyFor = (scoped: Actor, resource: Resource, actions: ModuleActions) => actions.approve && can(scoped, "placement:verify", resource);

export async function getCapabilities(actor: Actor): Promise<PlacementCapabilities> {
  const scoped = withStudentIdentity(actor);
  const actions = await moduleActions(actor);
  const student = actor.roles.includes("STUDENT");
  return {
    student,
    read: holdsPermission(scoped, "placement:read"),
    record: actions.create && holdsPermission(scoped, "placement:write"),
    verify: actions.approve && holdsPermission(scoped, "placement:verify"),
  };
}

export { and, studentWhere };
