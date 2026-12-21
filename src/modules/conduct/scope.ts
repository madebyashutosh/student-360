import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, withStudentIdentity } from "@/modules/access";
import { holdsPermission, studentResource, studentWhere } from "@/modules/mentoring";
import { MODULE, type AccessLevel, type CasePermissions, type ConductCapabilities } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });

export interface ModuleActions {
  view: boolean;
  create: boolean;
  edit: boolean;
  approve: boolean;
  manage: boolean;
}

export async function moduleActions(actor: Actor): Promise<ModuleActions> {
  const [view, create, edit, approve, manage] = await Promise.all(
    (["VIEW", "CREATE", "EDIT", "APPROVE", "MANAGE"] as const).map((a) => canAccessModule(actor, MODULE, a)),
  );
  return { view, create, edit, approve, manage };
}

/** Staff gate for every conduct operation: the module's VIEW action, and not a student account. */
export async function authorizeStaff(actor: Actor): Promise<ModuleActions> {
  await authorizeModule(actor, MODULE, "VIEW");
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
  return moduleActions(actor);
}

export interface CaseKey {
  status: string;
  studentId: string;
  reportedById: string;
  reviewerId: string | null;
}

export interface CaseAccess {
  level: AccessLevel | null;
  permissions: CasePermissions;
  /** Reviewing authority by assignment (not by role grant). */
  assigned: boolean;
  resource: Resource;
}

const NONE: CasePermissions = { editReport: false, review: false, decide: false, assign: false, uploadEvidence: false };

/**
 * Least-privilege access to one case. Nobody gets conduct records because of their role alone:
 * - FULL: a `conduct:read` grant that reaches the student (Administrator; HoD / Dean for their department), or being the
 *   reviewing authority assigned to this case.
 * - REPORTER: the staff member who filed the report sees their own report and its status, nothing from the review.
 * Review work (notes, response requests) needs the module's EDIT action plus `conduct:review` or the assignment; decisions
 * need APPROVE plus `conduct:decide`, and never the person who filed the report (separation of duties).
 */
export function accessFor(actor: Actor, row: CaseKey, resource: Resource, actions: ModuleActions): CaseAccess {
  const assigned = row.reviewerId === actor.userId;
  const reporter = row.reportedById === actor.userId;
  const granted = actions.view && can(actor, "conduct:read", resource);
  const level: AccessLevel | null = actions.view && (granted || assigned) ? "FULL" : actions.view && reporter ? "REPORTER" : null;
  if (!level) return { level, permissions: NONE, assigned, resource };

  const open = row.status !== "CLOSED";
  const review = level === "FULL" && actions.edit && (assigned || can(actor, "conduct:review", resource));
  const decide = level === "FULL" && actions.approve && !reporter && can(actor, "conduct:decide", resource);
  return {
    level,
    assigned,
    resource,
    permissions: {
      editReport: open && (review || (reporter && actions.create && row.status === "REPORTED")),
      review: open && review,
      decide: open && decide,
      assign: open && level === "FULL" && actions.edit && can(actor, "conduct:review", resource),
      uploadEvidence: open && (review || (reporter && actions.create && row.status === "REPORTED")),
    },
  };
}

/** Loads the student's scope fields and resolves access to a case. Throws NOT_FOUND-equivalent FORBIDDEN when there is none. */
export async function authorizeCase(actor: Actor, row: CaseKey): Promise<CaseAccess & { actions: ModuleActions }> {
  const actions = await authorizeStaff(actor);
  const access = accessFor(actor, row, await studentResource(row.studentId), actions);
  if (!access.level) throw AppError.forbidden();
  return { ...access, actions };
}

/** Rows the actor may list: a department/all read grant, an assignment, or their own reports. */
export function listScope(actor: Actor): Prisma.ConductCaseWhereInput {
  const clauses: Prisma.ConductCaseWhereInput[] = [{ reviewerId: actor.userId }, { reportedById: actor.userId }];
  if (holdsPermission(actor, "conduct:read")) {
    const reach = studentWhere(actor, "conduct:read");
    // An undefined filter means the grant reaches every student; it must not be passed on as a relation filter.
    if (!reach) return {};
    clauses.push({ student: reach });
  }
  return { OR: clauses };
}

/** Student account gate: own cases only, and only a matter that was explicitly shared. */
export async function authorizeStudent(actor: Actor): Promise<Actor> {
  await authorizeModule(actor, MODULE, "VIEW");
  const scoped = withStudentIdentity(actor);
  if (!scoped.studentId || !can(scoped, "conduct:respond", { studentId: scoped.studentId })) throw AppError.forbidden();
  return scoped;
}

export async function getCapabilities(actor: Actor): Promise<ConductCapabilities> {
  const student = actor.roles.includes("STUDENT");
  const actions = await moduleActions(actor);
  const holds = (p: Permission) => actions.view && holdsPermission(actor, p);
  const staff = !actor.roles.every((r) => r === "STUDENT");
  return {
    student,
    report: actions.create && holds("conduct:report"),
    cases: staff && actions.view,
    read: holds("conduct:read"),
    statistics: holds("conduct:statistics"),
    configure: actions.manage && can(actor, "conduct:review", {}),
  };
}
