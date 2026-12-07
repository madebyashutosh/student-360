import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import {
  describeRoleAccess,
  getEffectiveAccess,
  getPermissionMatrix,
  type EffectiveModuleAccess,
} from "@/modules/access";
import { ROLES, ROLE_META, levelOf, type ModuleAction, type Role } from "@/modules/access/shared";
import { isVisible, visibleArticles, type HelpArticle, type Viewer, type VisibilityRule } from "./catalog";
import { describeScopes, scopesFor } from "./scope";

export interface HelpContext {
  viewer: Viewer;
  access: EffectiveModuleAccess[];
  articles: HelpArticle[];
}

/** Everything the Help Center derives from the actor's live permissions. */
export async function getHelpContext(actor: Actor): Promise<HelpContext> {
  const access = await getEffectiveAccess(actor);
  const viewer: Viewer = {
    roles: actor.roles,
    viewableModules: new Set(access.filter((m) => m.granted.includes("VIEW")).map((m) => m.key)),
  };
  return { viewer, access, articles: visibleArticles(viewer) };
}

/** Throws FORBIDDEN unless the article's visibility rule admits the viewer. */
export async function requireArticleAccess(actor: Actor, rule: VisibilityRule): Promise<HelpContext> {
  const ctx = await getHelpContext(actor);
  if (!isVisible(rule, ctx.viewer)) throw AppError.forbidden();
  return ctx;
}

export interface AccessRow {
  key: string;
  name: string;
  description: string;
  route: string;
  enabled: boolean;
  implemented: boolean;
  available: ModuleAction[];
  granted: ModuleAction[];
  scope: string | null;
  /** Why a module is out of reach; null when the user holds at least View. */
  restriction: "disabled" | "no-permission" | null;
}

export interface MyAccess {
  name: string;
  email: string;
  status: string;
  roles: { role: Role; label: string }[];
  rows: AccessRow[];
}

export async function getMyAccess(actor: Actor): Promise<MyAccess> {
  const [access, profile] = await Promise.all([
    getEffectiveAccess(actor),
    prisma.userProfile.findUnique({ where: { userId: actor.userId }, select: { status: true } }),
  ]);
  return {
    name: actor.name ?? "",
    email: actor.email ?? "",
    status: profile?.status ?? "ACTIVE",
    roles: actor.roles.map((role) => ({ role, label: ROLE_META[role].label })),
    rows: access.map((m) => {
      const scopes = scopesFor(actor.roles, m.key);
      return {
        key: m.key,
        name: m.name,
        description: m.description,
        route: m.route,
        enabled: m.enabled,
        implemented: m.implemented,
        available: m.available,
        granted: m.granted,
        scope: m.granted.length && scopes.length ? describeScopes(scopes) : null,
        restriction: !m.enabled ? "disabled" : m.granted.includes("VIEW") ? null : "no-permission",
      };
    }),
  };
}

export interface RoleAccessTable {
  role: Role;
  rows: {
    key: string;
    name: string;
    route: string;
    implemented: boolean;
    level: ReturnType<typeof levelOf>;
    actions: ModuleAction[];
    scope: string | null;
  }[];
  /** Enabled modules the role cannot open. */
  restricted: { key: string; name: string }[];
  disabledCount: number;
}

/** Live module access for one role, shown in its guide. Visible only to holders of the role or access administrators. */
export async function getRoleAccessTable(actor: Actor, role: Role): Promise<RoleAccessTable> {
  const [{ access }, granted] = await Promise.all([
    requireArticleAccess(actor, { kind: "role", role }),
    describeRoleAccess([role]),
  ]);
  const byKey = new Map(granted.map((g) => [g.moduleKey, g]));
  const rows: RoleAccessTable["rows"] = [];
  const restricted: RoleAccessTable["restricted"] = [];
  for (const m of access.filter((a) => a.enabled)) {
    const g = byKey.get(m.key);
    if (!g) {
      restricted.push({ key: m.key, name: m.name });
      continue;
    }
    const scopes = scopesFor([role], m.key);
    rows.push({ key: m.key, name: m.name, route: m.route, implemented: m.implemented, level: g.level, actions: g.actions, scope: scopes.length ? describeScopes(scopes) : null });
  }
  return { role, rows, restricted, disabledCount: access.filter((a) => !a.enabled).length };
}

export interface ModuleLiveInfo {
  access: EffectiveModuleAccess;
  /** Only for users who may view module permissions. */
  rolesWithAccess: Role[] | null;
}

export async function getModuleLiveInfo(actor: Actor, moduleKey: string): Promise<ModuleLiveInfo> {
  const { access, viewer } = await requireArticleAccess(actor, { kind: "module", moduleKey });
  const own = access.find((m) => m.key === moduleKey);
  if (!own) throw AppError.notFound("Module not found");
  let rolesWithAccess: Role[] | null = null;
  if (viewer.viewableModules.has("module-management")) {
    const matrix = await getPermissionMatrix(actor);
    rolesWithAccess = matrix.roles.filter((r) => matrix.grants[r][moduleKey]?.includes("VIEW"));
  }
  return { access: own, rolesWithAccess };
}

export interface ComparisonModule {
  key: string;
  name: string;
  enabled: boolean;
  implemented: boolean;
  available: ModuleAction[];
  byRole: Record<Role, { granted: ModuleAction[]; scope: string | null }>;
}

/** Role × module comparison from the stored permission records. Requires module-management VIEW. */
export async function getRoleComparison(actor: Actor): Promise<{ roles: Role[]; modules: ComparisonModule[] }> {
  const matrix = await getPermissionMatrix(actor);
  return {
    roles: matrix.roles,
    modules: matrix.modules.map((m) => ({
      key: m.key,
      name: m.name,
      enabled: m.enabled,
      implemented: m.implemented,
      available: m.actions,
      byRole: Object.fromEntries(
        ROLES.map((role) => {
          const scopes = scopesFor([role], m.key);
          return [role, { granted: matrix.grants[role][m.key] ?? [], scope: scopes.length ? describeScopes(scopes) : null }];
        }),
      ) as ComparisonModule["byRole"],
    })),
  };
}
