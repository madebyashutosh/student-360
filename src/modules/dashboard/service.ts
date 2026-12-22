import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { canAccessPath, ROLE_HOME_PRIORITY, ROLE_META, type Role } from "@/modules/access";
import { academicYearOf } from "@/modules/events";
import { buildAdmin } from "./roles/admin";
import { buildEvents } from "./roles/events";
import { buildExam } from "./roles/exam";
import { buildHod } from "./roles/hod";
import { buildMentor } from "./roles/mentor";
import { buildPlacement } from "./roles/placement";
import { buildStudent } from "./roles/student";
import { buildTeacher } from "./roles/teacher";
import type { ActionItem, DashboardData, QuickAction, RoleBuild } from "./shared";

const BUILDERS: Partial<Record<Role, (actor: Actor) => Promise<RoleBuild>>> = {
  ADMINISTRATOR: buildAdmin,
  FACULTY: buildTeacher,
  STUDENT: buildStudent,
  MENTOR: buildMentor,
  EXAMINATION_STAFF: buildExam,
  EVENTS_COORDINATOR: buildEvents,
  PLACEMENT_STAFF: buildPlacement,
  HOD_DEAN: buildHod,
};

/** Roles that have a composed dashboard (the others keep the module launcher). */
export const hasDashboard = (role: Role): boolean => role in BUILDERS;

const rank = (a: ActionItem) => (a.overdue ? 0 : a.priority);

/** One entry per key (the more urgent / larger one wins); overdue first, then priority, then earliest due date. */
export function mergeActions(items: ActionItem[]): ActionItem[] {
  const byKey = new Map<string, ActionItem>();
  for (const item of items) {
    if (item.count <= 0) continue;
    const seen = byKey.get(item.key);
    if (!seen || rank(item) < rank(seen) || (rank(item) === rank(seen) && item.count > seen.count)) byKey.set(item.key, item);
  }
  return [...byKey.values()].sort(
    (a, b) => rank(a) - rank(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || b.count - a.count || a.title.localeCompare(b.title),
  );
}

/** Odd terms run July–January, even terms February–June. */
export function academicPeriodLabel(now: Date): string {
  const month = now.getUTCMonth();
  return `Academic year ${academicYearOf(now)} · ${month >= 6 || month === 0 ? "Odd" : "Even"} term`;
}

/** Quick actions only for destinations this actor may actually open (module permission), so no dead links. */
async function reachable(actor: Actor, actions: QuickAction[]): Promise<QuickAction[]> {
  const checks = await Promise.all(actions.map((a) => canAccessPath(actor, a.href.split("?")[0] ?? a.href)));
  return actions.filter((_, i) => checks[i]);
}

/** The signed-in user's dashboard for one role they hold. Every widget is scoped by the service that supplies it. */
export async function getDashboard(actor: Actor, role: Role): Promise<DashboardData> {
  const build = BUILDERS[role];
  if (!build || !actor.roles.includes(role)) throw AppError.forbidden();
  const built = await build(actor);
  const now = new Date();
  return {
    ...built,
    quickActions: await reachable(actor, built.quickActions),
    actions: mergeActions(built.actions),
    role,
    roleLabel: ROLE_META[role].label,
    name: actor.name?.trim() || actor.email || "there",
    generatedAt: now.toISOString(),
    academicPeriod: academicPeriodLabel(now),
  };
}

/** Pending work for the bell menu: the actor's primary role's Action Centre. */
export async function getNotifications(actor: Actor): Promise<{ role: Role | null; items: ActionItem[] }> {
  const role = ROLE_HOME_PRIORITY.find((r) => actor.roles.includes(r) && hasDashboard(r)) ?? null;
  if (!role) return { role, items: [] };
  const data = await getDashboard(actor, role);
  return { role, items: data.actions };
}
