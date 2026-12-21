import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, type ModuleAction } from "@/modules/access";
import { and, holdsPermission, studentResource, studentWhere, withMentoringScope } from "@/modules/mentoring";
import { MODULE, type EventsCapabilities } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });
export const actorLabel = (actor: Actor) => actor.name ?? actor.email ?? actor.userId;

/** Students identify by user id; mentors reach their students through the active assignments, read fresh on every call. */
export const withEventsScope = (actor: Actor): Promise<Actor> => withMentoringScope(actor);

/**
 * Module permission (which actions the role holds) and scope grant (which students) must both pass.
 * Returns the scope-resolved actor so callers can run further checks without reloading it.
 */
export async function authorizeForStudent(
  actor: Actor,
  action: ModuleAction,
  permission: Permission,
  studentId: string,
): Promise<{ scoped: Actor; resource: Resource }> {
  await authorizeModule(actor, MODULE, action);
  const [scoped, resource] = await Promise.all([withEventsScope(actor), studentResource(studentId)]);
  if (!can(scoped, permission, resource)) throw AppError.forbidden();
  return { scoped, resource };
}

/** List-level gate: the module action plus holding the permission at all. Rows are narrowed with `studentWhere`. */
export async function authorizeList(actor: Actor, permission: Permission = "achievement:read", action: ModuleAction = "VIEW"): Promise<Actor> {
  await authorizeModule(actor, MODULE, action);
  const scoped = await withEventsScope(actor);
  if (!holdsPermission(scoped, permission)) throw AppError.forbidden();
  return scoped;
}

/** Institution-wide event administration: the module action and the `event:manage` grant. */
export async function authorizeManageEvents(actor: Actor, action: ModuleAction): Promise<void> {
  await authorizeModule(actor, MODULE, action);
  if (!can(actor, "event:manage")) throw AppError.forbidden();
}

export interface ModuleActions {
  create: boolean;
  edit: boolean;
  approve: boolean;
}

export async function moduleActions(actor: Actor): Promise<ModuleActions> {
  const [create, edit, approve] = await Promise.all([
    canAccessModule(actor, MODULE, "CREATE"),
    canAccessModule(actor, MODULE, "EDIT"),
    canAccessModule(actor, MODULE, "APPROVE"),
  ]);
  return { create, edit, approve };
}

/** Whether the actor may verify records of this student: module APPROVE and a verify grant reaching the student. */
export const canVerifyFor = (scoped: Actor, resource: Resource, actions: ModuleActions) => actions.approve && can(scoped, "achievement:verify", resource);
/** Whether the actor may record on behalf of this student: module CREATE and a write grant reaching the student. */
export const canWriteFor = (scoped: Actor, resource: Resource, actions: ModuleActions) => actions.create && can(scoped, "achievement:write", resource);

export async function getCapabilities(actor: Actor): Promise<EventsCapabilities> {
  const [scoped, actions] = await Promise.all([withEventsScope(actor), moduleActions(actor)]);
  const isStudent = actor.roles.includes("STUDENT");
  return {
    student: isStudent,
    read: holdsPermission(scoped, "achievement:read") && !isStudent,
    manageEvents: actions.create && can(actor, "event:manage"),
    record: actions.create && holdsPermission(scoped, "achievement:write"),
    verify: actions.approve && holdsPermission(scoped, "achievement:verify"),
  };
}

/**
 * "Every student". An empty `{ student: {} }` inside an OR matches nothing in Prisma, so unrestricted grants must use an
 * explicit `is: {}` or administrators and coordinators would silently lose every unverified record.
 */
const ALL_STUDENTS = { is: {} } as const;

/**
 * Which achievements the actor may see: those within their read scope, narrowed so unverified records are only
 * visible to their owner, their creator, and staff whose write or verify rights reach the student.
 */
export function achievementVisibility(scoped: Actor, actions: ModuleActions): Prisma.AchievementWhereInput {
  const unrestricted: Prisma.AchievementWhereInput[] = [{ status: "APPROVED" }, { createdById: scoped.userId }];
  if (scoped.studentId) unrestricted.push({ studentId: scoped.studentId });
  if (actions.approve) unrestricted.push({ student: studentWhere(scoped, "achievement:verify") ?? ALL_STUDENTS });
  if (actions.create) unrestricted.push({ student: studentWhere(scoped, "achievement:write") ?? ALL_STUDENTS });
  return and<Prisma.AchievementWhereInput>({ student: studentWhere(scoped, "achievement:read") }, { OR: unrestricted });
}

/** The same rule for participation records. */
export function participationVisibility(scoped: Actor, actions: ModuleActions): Prisma.EventParticipationWhereInput {
  const unrestricted: Prisma.EventParticipationWhereInput[] = [{ verificationStatus: "APPROVED" }, { createdById: scoped.userId }];
  if (scoped.studentId) unrestricted.push({ studentId: scoped.studentId });
  if (actions.approve) unrestricted.push({ student: studentWhere(scoped, "achievement:verify") ?? ALL_STUDENTS });
  if (actions.create) unrestricted.push({ student: studentWhere(scoped, "achievement:write") ?? ALL_STUDENTS });
  return and<Prisma.EventParticipationWhereInput>({ student: studentWhere(scoped, "achievement:read") }, { OR: unrestricted });
}

/** Whether the viewer sees records that are not approved for this student. */
export function seesUnapproved(scoped: Actor, resource: Resource, actions: ModuleActions): boolean {
  return scoped.studentId === resource.studentId || canVerifyFor(scoped, resource, actions) || canWriteFor(scoped, resource, actions);
}
