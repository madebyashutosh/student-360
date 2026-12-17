import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, withStudentIdentity, type ModuleAction } from "@/modules/access";
import { MODULE, type LectureView } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });
export const actorLabel = (actor: Actor) => actor.name ?? actor.email ?? actor.userId;

/**
 * Module permission (what the role may do at all) and scope grant (which records) must both pass.
 * An empty resource is a list-level check; callers narrow rows with `departmentScope`.
 */
export async function authorizeSchedule(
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

/** Whether the actor holds a grant for the permission that is not limited to their own records. */
export const holdsWide = (actor: Actor, permission: Permission): boolean =>
  actor.roles.some((role) => ROLE_GRANTS[role].some((g) => g.permission === permission && g.scope !== "self"));

export const isStudentOnly = (actor: Actor): boolean => !holdsWide(actor, "schedule:read");

/**
 * Faculty whose only schedule access comes from the FACULTY role. They see just their own classes, plans, progress
 * and history; any other role with a department-wide or institution-wide schedule grant lifts the restriction.
 */
export const isFacultyOnly = (actor: Actor): boolean =>
  actor.roles.includes("FACULTY") &&
  !actor.roles.some((role) => role !== "FACULTY" && ROLE_GRANTS[role].some((g) => g.permission === "schedule:read" && g.scope !== "self"));

/** Where-fragment for the program / admission year / section filters of lecture plans and sessions. */
export function sectionFilter(f: { program?: string; year?: number; section?: string }): { sectionId?: string; section?: { programId?: string; admissionYear?: number } } {
  return {
    ...(f.section ? { sectionId: f.section } : {}),
    ...(f.program || f.year ? { section: { ...(f.program ? { programId: f.program } : {}), ...(f.year ? { admissionYear: f.year } : {}) } } : {}),
  };
}

/** The section and semester a student currently belongs to. */
export async function studentPlacement(userId: string): Promise<{ sectionId: string | null; semester: number | null }> {
  const profile = await prisma.studentProfile.findUnique({ where: { userId }, select: { sectionId: true, semester: true } });
  return { sectionId: profile?.sectionId ?? null, semester: profile?.semester ?? null };
}

/** Resource for a department-scoped write; rejects when the department is outside the actor's grant. */
export async function authorizeDepartmentWrite(actor: Actor, action: ModuleAction, departmentId: string): Promise<void> {
  await authorizeSchedule(actor, action, "schedule:write", { departmentId });
}

/**
 * Whether the actor may see one lecture at all: students their own section's, faculty-only users their own classes, and
 * everyone else lectures of the departments their grants reach. The single visibility rule for lecture-level reads.
 */
export async function assertLectureVisible(actor: Actor, lecture: Pick<LectureView, "departmentId" | "sectionId" | "facultyId">): Promise<void> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (!placement.sectionId || placement.sectionId !== lecture.sectionId) throw AppError.forbidden();
    return;
  }
  const scope = departmentScope(actor, "schedule:read");
  if (scope && !scope.includes(lecture.departmentId)) throw AppError.forbidden();
  if (isFacultyOnly(actor) && lecture.facultyId !== actor.userId) throw AppError.forbidden();
}
