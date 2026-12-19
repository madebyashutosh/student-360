import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Permission, Scope } from "@/lib/permissions/types";
import type { Role } from "@/modules/access/shared";

/**
 * Which scope grants (`@/lib/permissions`) back each module. Modules absent here have no
 * record-level scope: module permission alone decides access.
 */
const MODULE_PERMISSIONS: Record<string, Permission[]> = {
  students: ["student:read", "student:write"],
  academics: ["academics:read", "academics:write"],
  attendance: ["attendance:read", "attendance:write"],
  mentoring: ["mentoring:read", "mentoring:write"],
  events: ["event:manage", "achievement:read", "achievement:submit", "achievement:verify"],
  placements: ["placement:read", "placement:write"],
  "recognition-conduct": ["recognition:read", "recognition:write", "recognition:configure"],
  conduct: ["conduct:report", "conduct:read", "conduct:review", "conduct:decide", "conduct:respond"],
  reports: ["report:read"],
};

export const SCOPE_LABELS: Record<Scope, string> = {
  all: "All records",
  department: "Own department",
  assigned: "Assigned students",
  self: "Own records only",
};

const SCOPE_BREADTH: Scope[] = ["all", "department", "assigned", "self"];

/** Distinct record scopes the roles' grants give within a module, widest first. Empty = not record-scoped. */
export function scopesFor(roles: readonly Role[], moduleKey: string): Scope[] {
  const permissions = MODULE_PERMISSIONS[moduleKey];
  if (!permissions) return [];
  const found = new Set<Scope>();
  for (const role of roles) {
    for (const grant of ROLE_GRANTS[role]) {
      if (permissions.includes(grant.permission)) found.add(grant.scope);
    }
  }
  return SCOPE_BREADTH.filter((s) => found.has(s));
}

export function describeScopes(scopes: readonly Scope[]): string {
  return scopes.map((s) => SCOPE_LABELS[s]).join(", ");
}
