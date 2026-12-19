import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { EXTRA_NAV, MODULE_BY_KEY, moduleKeyForPath, presetFor, rolesHoldNavGrant } from "./registry";
import type { SetRolePermissionInput, UpdateModuleInput } from "./schemas";
import { syncModuleRegistry } from "./sync";
import {
  ACTIONS,
  CATEGORY_ORDER,
  ROLES,
  ROLE_META,
  homeForRoles,
  levelOf,
  normalizeActions,
  roleForDashboardPath,
  type ModuleAction,
  type ModuleCategory,
  type NavModule,
  type Role,
} from "./shared";

export interface ModuleView {
  key: string;
  name: string;
  description: string;
  icon: string;
  route: string;
  category: ModuleCategory;
  enabled: boolean;
  isCore: boolean;
  showInNav: boolean;
  /** False when the module is registered but has no pages yet. */
  implemented: boolean;
  actions: ModuleAction[];
  assignedRoles: Role[];
}

export interface PermissionMatrix {
  modules: ModuleView[];
  roles: Role[];
  /** role → moduleKey → granted actions. */
  grants: Record<Role, Record<string, ModuleAction[]>>;
}

let registryReady: Promise<void> | undefined;

/** Syncs the code registry into the database once per process. */
export function ensureRegistry(): Promise<void> {
  registryReady ??= prisma
    .$transaction((tx) => syncModuleRegistry(tx), { timeout: 30_000, maxWait: 10_000 })
    .catch((err) => {
      registryReady = undefined;
      throw err;
    });
  return registryReady;
}

const isAdministrator = (actor: Actor) => actor.roles.includes("ADMINISTRATOR");

/** Enabled modules → actions the actor holds, read fresh from the database on every call. */
async function loadAccess(actor: Actor): Promise<Map<string, Set<ModuleAction>>> {
  await ensureRegistry();
  const modules = await prisma.appModule.findMany({
    where: { enabled: true },
    select: {
      key: true,
      actions: true,
      permissions: { where: { role: { in: actor.roles } }, select: { action: true } },
    },
  });
  const access = new Map<string, Set<ModuleAction>>();
  for (const m of modules) {
    // Administrators always hold every action of every enabled module (not editable).
    const granted = isAdministrator(actor) ? m.actions : m.permissions.map((p) => p.action);
    if (granted.length) access.set(m.key, new Set(granted));
  }
  return access;
}

/**
 * Module-level gate: the module must be enabled and one of the actor's roles must hold the action.
 * This does NOT grant access to individual student records; scope (self / assigned / department)
 * is still enforced separately with `authorize()` from `@/lib/permissions`.
 */
export async function authorizeModule(
  actor: Actor,
  moduleKey: string,
  action: ModuleAction = "VIEW",
): Promise<void> {
  const access = await loadAccess(actor);
  if (!access.get(moduleKey)?.has(action)) throw AppError.forbidden();
}

export async function canAccessModule(
  actor: Actor,
  moduleKey: string,
  action: ModuleAction = "VIEW",
): Promise<boolean> {
  return (await loadAccess(actor)).get(moduleKey)?.has(action) ?? false;
}

/** Sidebar entries the actor may see: enabled, implemented, shown in navigation, and viewable. */
export async function getNavigation(actor: Actor): Promise<NavModule[]> {
  const [access, modules] = await Promise.all([
    loadAccess(actor),
    prisma.appModule.findMany({ where: { enabled: true, showInNav: true }, orderBy: { sortOrder: "asc" } }),
  ]);
  const nav: NavModule[] = [];
  for (const m of modules) {
    if (!MODULE_BY_KEY.get(m.key)?.implemented || !access.get(m.key)?.has("VIEW") || !rolesHoldNavGrant(actor.roles, m.key)) continue;
    nav.push({
      key: m.key,
      name: m.key === "dashboard" && isAdministrator(actor) ? "Overview" : (MODULE_BY_KEY.get(m.key)?.navLabel ?? m.name),
      icon: m.icon,
      route: m.key === "dashboard" ? homeForRoles(actor.roles) : m.route,
      category: m.category,
      sortOrder: m.sortOrder,
    });
    for (const extra of EXTRA_NAV.filter((e) => e.moduleKey === m.key)) {
      nav.push({ key: extra.key, name: extra.name, icon: extra.icon, route: extra.route, category: m.category, sortOrder: extra.sortOrder });
    }
  }
  return nav.sort((a, b) => a.sortOrder - b.sortOrder);
}

/** Whether the actor may open `pathname`. Used to validate post-login callback URLs. */
export async function canAccessPath(actor: Actor, pathname: string): Promise<boolean> {
  if (pathname === "/" || pathname === "/dashboard") return true;
  const access = await loadAccess(actor);

  const dashboardRole = roleForDashboardPath(pathname);
  if (dashboardRole) return actor.roles.includes(dashboardRole) && !!access.get("dashboard")?.has("VIEW");

  const key = moduleKeyForPath(pathname);
  return !!key && !!access.get(key)?.has("VIEW");
}

function toView(
  m: {
    key: string;
    name: string;
    description: string;
    icon: string;
    route: string;
    category: ModuleCategory;
    enabled: boolean;
    isCore: boolean;
    showInNav: boolean;
    actions: ModuleAction[];
    permissions: { role: Role }[];
  },
): ModuleView {
  return {
    key: m.key,
    name: m.name,
    description: m.description,
    icon: m.icon,
    route: m.route,
    category: m.category,
    enabled: m.enabled,
    isCore: m.isCore,
    showInNav: m.showInNav,
    implemented: MODULE_BY_KEY.get(m.key)?.implemented ?? false,
    actions: m.actions,
    assignedRoles: ROLES.filter((r) => r === "ADMINISTRATOR" || m.permissions.some((p) => p.role === r)),
  };
}

export async function listModules(actor: Actor): Promise<ModuleView[]> {
  await authorizeModule(actor, "module-management", "VIEW");
  const rows = await prisma.appModule.findMany({
    orderBy: { sortOrder: "asc" },
    include: { permissions: { select: { role: true }, distinct: ["role"] } },
  });
  return rows
    .map(toView)
    .sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        (MODULE_BY_KEY.get(a.key)?.sortOrder ?? 0) - (MODULE_BY_KEY.get(b.key)?.sortOrder ?? 0),
    );
}

export async function getPermissionMatrix(actor: Actor): Promise<PermissionMatrix> {
  const modules = await listModules(actor);
  const rows = await prisma.rolePermission.findMany({ select: { role: true, moduleKey: true, action: true } });
  const grants = Object.fromEntries(ROLES.map((r) => [r, {}])) as PermissionMatrix["grants"];
  for (const m of modules) {
    for (const role of ROLES) {
      grants[role][m.key] =
        role === "ADMINISTRATOR"
          ? m.actions
          : ACTIONS.filter((a) => rows.some((r) => r.role === role && r.moduleKey === m.key && r.action === a));
    }
  }
  return { modules, roles: [...ROLES], grants };
}

export async function setModuleState(actor: Actor, moduleKey: string, input: UpdateModuleInput) {
  await authorizeModule(actor, "module-management", "MANAGE");
  const current = await prisma.appModule.findUnique({ where: { key: moduleKey } });
  if (!current) throw AppError.notFound("Module not found");
  if (input.enabled === false && current.isCore) {
    throw AppError.conflict(`${current.name} is a core module and cannot be disabled`);
  }

  const data = {
    enabled: input.enabled ?? current.enabled,
    showInNav: input.showInNav ?? current.showInNav,
  };
  await prisma.$transaction(async (tx) => {
    await tx.appModule.update({ where: { key: moduleKey }, data });
    const toggled = data.enabled !== current.enabled;
    await recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: toggled ? (data.enabled ? "MODULE_ENABLED" : "MODULE_DISABLED") : "MODULE_UPDATED",
      targetType: "MODULE",
      targetId: moduleKey,
      targetLabel: current.name,
      summary: toggled
        ? `${data.enabled ? "Enabled" : "Disabled"} module ${current.name}`
        : `Navigation display for ${current.name} ${data.showInNav ? "shown" : "hidden"}`,
      changes: {
        before: { enabled: current.enabled, showInNav: current.showInNav },
        after: data,
      },
    });
  });
}

export async function setRolePermission(actor: Actor, input: SetRolePermissionInput) {
  await authorizeModule(actor, "module-management", "MANAGE");
  if (input.role === "ADMINISTRATOR") {
    throw AppError.conflict("Administrator permissions are fixed and cannot be reduced");
  }
  const target = await prisma.appModule.findUnique({ where: { key: input.moduleKey } });
  if (!target) throw AppError.notFound("Module not found");

  const next = normalizeActions(input.actions, target.actions);
  await prisma.$transaction(async (tx) => {
    const before = (
      await tx.rolePermission.findMany({
        where: { role: input.role, moduleKey: target.key },
        select: { action: true },
      })
    ).map((r) => r.action);
    await tx.rolePermission.deleteMany({ where: { role: input.role, moduleKey: target.key } });
    if (next.length) {
      await tx.rolePermission.createMany({
        data: next.map((action) => ({ role: input.role, moduleKey: target.key, action })),
      });
    }
    await recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: "PERMISSION_CHANGED",
      targetType: "ROLE",
      targetId: input.role,
      targetLabel: ROLE_META[input.role].label,
      summary: `${ROLE_META[input.role].label} access to ${target.name}: ${levelOf(before)} → ${levelOf(next)}`,
      changes: { module: target.key, before, after: next },
    });
  });
}

/** Restores one role's permissions to the built-in preset for every target. */
export async function resetRolePreset(actor: Actor, role: Role) {
  await authorizeModule(actor, "module-management", "MANAGE");
  if (role === "ADMINISTRATOR") throw AppError.conflict("Administrator permissions are fixed");

  await prisma.$transaction(async (tx) => {
    const modules = await tx.appModule.findMany({ select: { key: true } });
    await tx.rolePermission.deleteMany({ where: { role } });
    const rows = modules.flatMap((m) => presetFor(role, m.key).map((action) => ({ role, moduleKey: m.key, action })));
    if (rows.length) await tx.rolePermission.createMany({ data: rows });
    await recordAudit(tx, {
      actor: { id: actor.userId, label: actor.email },
      action: "ROLE_PRESET_RESET",
      targetType: "ROLE",
      targetId: role,
      targetLabel: ROLE_META[role].label,
      summary: `Restored the default permission preset for ${ROLE_META[role].label}`,
    });
  });
}

export interface RoleSummary {
  role: Role;
  label: string;
  description: string;
  home: string;
  userCount: number;
  moduleCount: number;
}

export async function listRoles(actor: Actor): Promise<RoleSummary[]> {
  await authorizeModule(actor, "module-management", "VIEW");
  const [counts, perms, enabledCount] = await Promise.all([
    prisma.userRole.groupBy({ by: ["role"], _count: { _all: true } }),
    prisma.rolePermission.findMany({
      where: { action: "VIEW", module: { enabled: true } },
      select: { role: true },
    }),
    prisma.appModule.count({ where: { enabled: true } }),
  ]);
  return ROLES.map((role) => ({
    role,
    label: ROLE_META[role].label,
    description: ROLE_META[role].description,
    home: ROLE_META[role].home,
    userCount: counts.find((c) => c.role === role)?._count._all ?? 0,
    moduleCount: role === "ADMINISTRATOR" ? enabledCount : perms.filter((p) => p.role === role).length,
  }));
}

export interface RoleAccessRow {
  moduleKey: string;
  name: string;
  route: string;
  level: ReturnType<typeof levelOf>;
  actions: ModuleAction[];
}

/**
 * Modules reachable through the given roles (enabled modules only).
 * Performs no authorization itself: callers must already be authorized to view the subject.
 */
export async function describeRoleAccess(roles: readonly Role[]): Promise<RoleAccessRow[]> {
  await ensureRegistry();
  const modules = await prisma.appModule.findMany({
    where: { enabled: true },
    orderBy: { sortOrder: "asc" },
    select: {
      key: true,
      name: true,
      route: true,
      actions: true,
      permissions: { where: { role: { in: [...roles] } }, select: { action: true } },
    },
  });
  const isAdmin = roles.includes("ADMINISTRATOR");
  return modules.flatMap((m) => {
    const actions = isAdmin ? m.actions : ACTIONS.filter((a) => m.permissions.some((p) => p.action === a));
    return actions.length
      ? [{ moduleKey: m.key, name: m.name, route: m.route, level: levelOf(actions), actions }]
      : [];
  });
}

export interface EffectiveModuleAccess {
  key: string;
  name: string;
  description: string;
  route: string;
  category: ModuleCategory;
  enabled: boolean;
  implemented: boolean;
  /** Actions the module offers at all. */
  available: ModuleAction[];
  /** Actions the actor holds. Always empty while the module is disabled. */
  granted: ModuleAction[];
}

/**
 * The actor's own effective access to every registered module, including disabled ones
 * (reported as such, never as accessible). Uses the same rules as `authorizeModule`.
 */
export async function getEffectiveAccess(actor: Actor): Promise<EffectiveModuleAccess[]> {
  await ensureRegistry();
  const rows = await prisma.appModule.findMany({
    orderBy: { sortOrder: "asc" },
    select: {
      key: true,
      name: true,
      description: true,
      route: true,
      category: true,
      enabled: true,
      actions: true,
      permissions: { where: { role: { in: actor.roles } }, select: { action: true } },
    },
  });
  return rows
    .map((m) => {
      const held = isAdministrator(actor) ? m.actions : m.permissions.map((p) => p.action);
      return {
        key: m.key,
        name: m.name,
        description: m.description,
        route: m.route,
        category: m.category,
        enabled: m.enabled,
        implemented: MODULE_BY_KEY.get(m.key)?.implemented ?? false,
        available: m.actions,
        granted: m.enabled ? ACTIONS.filter((a) => held.includes(a) && m.actions.includes(a)) : [],
      };
    })
    .sort(
      (a, b) =>
        CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category) ||
        (MODULE_BY_KEY.get(a.key)?.sortOrder ?? 0) - (MODULE_BY_KEY.get(b.key)?.sortOrder ?? 0),
    );
}

/* ---------------------- role assignments & history ---------------------- */

export interface RoleAssignmentRow {
  userId: string;
  name: string;
  email: string;
  role: Role;
  status: string;
  assignedAt: string;
}

/** Who holds which role. A user holding several roles appears once per role. */
export async function listRoleAssignments(actor: Actor, filter: { role?: Role; q?: string }, limit = 500): Promise<RoleAssignmentRow[]> {
  await authorizeModule(actor, "module-management", "VIEW");
  const q = filter.q?.trim();
  const rows = await prisma.userRole.findMany({
    where: {
      ...(filter.role ? { role: filter.role } : {}),
      ...(q ? { user: { OR: [{ name: { contains: q, mode: "insensitive" } }, { email: { contains: q, mode: "insensitive" } }] } } : {}),
    },
    select: { userId: true, role: true, createdAt: true, user: { select: { name: true, email: true, profile: { select: { status: true } } } } },
    orderBy: [{ role: "asc" }, { user: { name: "asc" } }],
    take: limit,
  });
  return rows.map((r) => ({ userId: r.userId, name: r.user.name, email: r.user.email, role: r.role, status: r.user.profile?.status ?? "ACTIVE", assignedAt: r.createdAt.toISOString() }));
}

const ACCESS_HISTORY_ACTIONS = ["MODULE_ENABLED", "MODULE_DISABLED", "MODULE_UPDATED", "PERMISSION_CHANGED", "ROLE_PRESET_RESET", "USER_ROLES_CHANGED"];

/** Changes to modules, permissions and role assignments. */
export async function listAccessHistory(actor: Actor, limit = 100) {
  await authorizeModule(actor, "module-management", "VIEW");
  return prisma.auditLog.findMany({
    where: { action: { in: ACCESS_HISTORY_ACTIONS } },
    select: { id: true, action: true, actorId: true, actorLabel: true, targetType: true, targetId: true, targetLabel: true, summary: true, changes: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}
