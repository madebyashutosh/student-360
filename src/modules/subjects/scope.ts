import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, withStudentIdentity, type ModuleAction } from "@/modules/access";
import { MODULE } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

/**
 * Module permission (what the role may do at all) and scope grant (which departments) must both pass.
 * An empty resource is a list-level check; callers narrow rows with `departmentScope`.
 */
export async function authorizeSubjects(actor: Actor, action: ModuleAction, permission: Permission, resource: Resource = {}): Promise<void> {
  await authorizeModule(actor, MODULE, action);
  const listLevel = Object.values(resource).every((v) => v === undefined);
  const allowed = listLevel
    ? actor.roles.some((role) => ROLE_GRANTS[role].some((g) => g.permission === permission))
    : can(withStudentIdentity(actor), permission, resource);
  if (!allowed) throw AppError.forbidden();
}

/** Subjects are institution-wide reference data: any holder of module View may read the catalogue. */
export const authorizeSubjectRead = (actor: Actor) => authorizeModule(actor, MODULE, "VIEW");

/** Catalogue and offering writes: module action plus `academics:write` in the subject's department. */
export const authorizeCatalogueWrite = (actor: Actor, action: ModuleAction, departmentId: string) =>
  authorizeSubjects(actor, action, "academics:write", { departmentId });

/** Lecture plan writes: module action plus `schedule:write` in the subject's department. */
export const authorizePlanWrite = (actor: Actor, action: ModuleAction, departmentId: string) =>
  authorizeSubjects(actor, action, "schedule:write", { departmentId });

/** Whether the actor may see drafts and archived lecture plan versions (otherwise only the published one). */
export async function canSeeAllVersions(actor: Actor, departmentId: string): Promise<boolean> {
  return (await canAccessModule(actor, MODULE, "EDIT")) && can(withStudentIdentity(actor), "schedule:write", { departmentId });
}
