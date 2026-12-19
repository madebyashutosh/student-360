import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Actor, Permission, Resource } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, studentScopeFilter, withStudentIdentity, type ModuleAction } from "@/modules/access";
import { MODULE, type PersonRef, type StudentRef } from "./shared";

export const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });
export const actorLabel = (actor: Actor) => actor.name ?? actor.email ?? actor.userId;

/** Mentors reach their students through the active MentorAssignment rows, read fresh on every call. */
export async function withMentoringScope(actor: Actor): Promise<Actor> {
  const scoped = withStudentIdentity(actor);
  if (!actor.roles.includes("MENTOR")) return scoped;
  const rows = await prisma.mentorAssignment.findMany({ where: { mentorId: actor.userId, endedAt: null }, select: { studentId: true } });
  return { ...scoped, assignedStudentIds: rows.map((r) => r.studentId) };
}

export async function studentResource(studentId: string): Promise<Required<Pick<Resource, "studentId">> & Resource> {
  const student = await prisma.studentProfile.findUnique({
    where: { userId: studentId },
    select: { userId: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) throw AppError.notFound("Student not found");
  return { studentId: student.userId, departmentId: student.user.profile?.departmentId ?? undefined };
}

/**
 * Module permission (what the role may do) and scope grant (which students) must both pass.
 * Returns the scope-resolved actor so callers can run further checks without reloading it.
 */
export async function authorizeMentoring(
  actor: Actor,
  action: ModuleAction,
  permission: Permission,
  studentId: string,
): Promise<{ scoped: Actor; resource: Resource }> {
  await authorizeModule(actor, MODULE, action);
  const [scoped, resource] = await Promise.all([withMentoringScope(actor), studentResource(studentId)]);
  if (!can(scoped, permission, resource)) throw AppError.forbidden();
  return { scoped, resource };
}

/** List-level gate: the module action plus holding the permission at all. Rows are narrowed with `studentWhere`. */
export async function authorizeMentoringList(actor: Actor, permission: Permission = "mentoring:read", action: ModuleAction = "VIEW"): Promise<Actor> {
  await authorizeModule(actor, MODULE, action);
  const scoped = await withMentoringScope(actor);
  if (!holdsPermission(scoped, permission)) throw AppError.forbidden();
  return scoped;
}

/** Whether any of the actor's roles carries the permission at all (any scope). */
export const holdsPermission = (actor: Actor, permission: Permission): boolean =>
  actor.roles.some((r) => ROLE_GRANTS[r].some((g) => g.permission === permission));

/** StudentProfile rows the actor's grants for `permission` reach. Undefined = unrestricted. */
export function studentWhere(scoped: Actor, permission: Permission = "mentoring:read"): Prisma.StudentProfileWhereInput | undefined {
  const filter = studentScopeFilter(scoped, permission);
  return filter ? { user: filter } : undefined;
}

export const and = <T>(...parts: (T | undefined)[]): { AND: T[] } => ({ AND: parts.filter((p): p is T => p !== undefined) });

/**
 * Confidential notes are a separate visibility level. They need the `mentoring:confidential` grant over the
 * student; a grant that reaches the student only through a department scope (HoD / Dean) additionally needs the
 * mentoring module's MANAGE action, so access beyond the assigned mentor and administrator is an explicit decision.
 */
export async function canSeeConfidential(actor: Actor, scoped: Actor, resource: Resource): Promise<boolean> {
  if (can({ ...scoped, departmentIds: [] }, "mentoring:confidential", resource)) return true;
  return can(scoped, "mentoring:confidential", resource) && (await canAccessModule(actor, MODULE, "MANAGE"));
}

export const studentRefSelect = {
  userId: true,
  admissionYear: true,
  semester: true,
  user: { select: { name: true, profile: { select: { institutionalId: true, department: { select: { name: true } } } } } },
} satisfies Prisma.StudentProfileSelect;

type StudentRefRow = Prisma.StudentProfileGetPayload<{ select: typeof studentRefSelect }>;

export const toStudentRef = (p: StudentRefRow): StudentRef => ({
  id: p.userId,
  name: p.user.name,
  institutionalId: p.user.profile?.institutionalId ?? null,
  department: p.user.profile?.department?.name ?? null,
  admissionYear: p.admissionYear,
  semester: p.semester,
});

/** Display names for staff ids stored as plain strings. Unknown ids are simply absent. */
export async function personMap(ids: (string | null | undefined)[]): Promise<Map<string, PersonRef>> {
  const unique = [...new Set(ids.filter((id): id is string => !!id))];
  if (!unique.length) return new Map();
  const users = await prisma.user.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(users.map((u) => [u.id, { id: u.id, name: u.name }]));
}

export const personOf = (map: Map<string, PersonRef>, id: string | null | undefined): PersonRef | null => (id ? (map.get(id) ?? { id, name: "Removed user" }) : null);

export function pageOf<T>(items: T[], total: number, page: number, pageSize: number) {
  return { items, total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)) };
}

/** Clamps a requested page to the last page that exists. */
export const clampPage = (total: number, page: number, pageSize: number) => Math.min(page, Math.max(1, Math.ceil(total / pageSize)));

/** Case-insensitive student search across name, institutional ID and admission number. */
export const studentSearch = (q: string | undefined): Prisma.StudentProfileWhereInput | undefined =>
  q
    ? {
        OR: [
          { user: { name: { contains: q, mode: "insensitive" } } },
          { user: { profile: { institutionalId: { contains: q, mode: "insensitive" } } } },
          { admissionNumber: { contains: q, mode: "insensitive" } },
        ],
      }
    : undefined;
