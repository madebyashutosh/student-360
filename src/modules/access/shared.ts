import type { ModuleAction, ModuleCategory, Role } from "@/generated/prisma/enums";

export type { ModuleAction, ModuleCategory, Role };

export const ROLES = [
  "ADMINISTRATOR",
  "STUDENT",
  "FACULTY",
  "MENTOR",
  "EXAMINATION_STAFF",
  "EVENTS_COORDINATOR",
  "PLACEMENT_STAFF",
  "HOD_DEAN",
  "ACADEMIC_COORDINATOR",
] as const satisfies readonly Role[];

export const ACTIONS = [
  "VIEW",
  "CREATE",
  "EDIT",
  "DELETE",
  "EXPORT",
  "APPROVE",
  "MANAGE",
] as const satisfies readonly ModuleAction[];

export const ACTION_LABELS: Record<ModuleAction, string> = {
  VIEW: "View",
  CREATE: "Create",
  EDIT: "Edit",
  DELETE: "Delete",
  EXPORT: "Export",
  APPROVE: "Approve / Verify",
  MANAGE: "Manage",
};

export const CATEGORY_LABELS: Record<ModuleCategory, string> = {
  STUDENT_OPERATIONS: "Student Operations",
  ACADEMIC_OPERATIONS: "Academic Operations",
  STUDENT_DEVELOPMENT: "Student Development",
  ADMINISTRATION: "Administration",
  GOVERNANCE: "Governance",
};

export const CATEGORY_ORDER: ModuleCategory[] = [
  "STUDENT_OPERATIONS",
  "ACADEMIC_OPERATIONS",
  "STUDENT_DEVELOPMENT",
  "ADMINISTRATION",
  "GOVERNANCE",
];

export interface RoleMeta {
  label: string;
  description: string;
  /** Default landing page after sign-in. Central, single place to configure. */
  home: string;
}

export const ROLE_META: Record<Role, RoleMeta> = {
  ADMINISTRATOR: {
    label: "Administrator",
    description: "Full administrative access to users, modules, permissions and audit history.",
    home: "/admin/dashboard",
  },
  STUDENT: {
    label: "Student",
    description: "Own profile, academic records, attendance, achievements and placement information.",
    home: "/student/dashboard",
  },
  FACULTY: {
    label: "Teacher / Faculty",
    description: "Assigned students; academic records and attendance within assigned responsibilities.",
    home: "/faculty/dashboard",
  },
  MENTOR: {
    label: "Mentor",
    description: "Assigned students and their mentoring records.",
    home: "/mentor/dashboard",
  },
  EXAMINATION_STAFF: {
    label: "Examination Staff",
    description: "Academic records and marks management.",
    home: "/examinations/dashboard",
  },
  EVENTS_COORDINATOR: {
    label: "Events Coordinator",
    description: "Events and achievements, including verification.",
    home: "/events/dashboard",
  },
  PLACEMENT_STAFF: {
    label: "Placement Staff",
    description: "Placement record management.",
    home: "/placements/dashboard",
  },
  ACADEMIC_COORDINATOR: {
    label: "Academic Coordinator",
    description: "Lecture plans, semester calendars, timetables and academic progress monitoring.",
    home: "/coordinator/dashboard",
  },
  HOD_DEAN: {
    label: "HoD / Dean",
    description: "Department-level student records and reports within authorised scope.",
    home: "/institution/dashboard",
  },
};

/** When a user holds several roles, the first match here decides the default dashboard. */
export const ROLE_HOME_PRIORITY: Role[] = [
  "ADMINISTRATOR",
  "HOD_DEAN",
  "ACADEMIC_COORDINATOR",
  "EXAMINATION_STAFF",
  "PLACEMENT_STAFF",
  "EVENTS_COORDINATOR",
  "FACULTY",
  "MENTOR",
  "STUDENT",
];

export const FALLBACK_HOME = "/access-denied";

export function homeForRoles(roles: readonly Role[]): string {
  const role = ROLE_HOME_PRIORITY.find((r) => roles.includes(r));
  return role ? ROLE_META[role].home : FALLBACK_HOME;
}

/** Role whose dashboard lives at the given path, if any. */
export function roleForDashboardPath(pathname: string): Role | undefined {
  return ROLES.find((r) => ROLE_META[r].home === pathname);
}

export type PermissionLevel = "none" | "view" | "edit" | "full";

export const LEVEL_LABELS: Record<PermissionLevel, string> = {
  none: "No access",
  view: "View only",
  edit: "Create / edit",
  full: "Full management",
};

/** Collapses a set of actions into the coarse level shown in the permission matrix. */
export function levelOf(actions: Iterable<ModuleAction>): PermissionLevel {
  const set = new Set(actions);
  if (set.has("MANAGE")) return "full";
  if (set.size === 0) return "none";
  if ([...set].some((a) => a !== "VIEW")) return "edit";
  return set.has("VIEW") ? "view" : "none";
}

/** Normalises a requested action set: only available actions; anything beyond VIEW implies VIEW. */
export function normalizeActions(
  requested: Iterable<ModuleAction>,
  available: readonly ModuleAction[],
): ModuleAction[] {
  const set = new Set([...requested].filter((a) => available.includes(a)));
  if (set.size > 0) set.add("VIEW");
  return ACTIONS.filter((a) => set.has(a) && available.includes(a));
}

export interface NavModule {
  key: string;
  name: string;
  icon: string;
  route: string;
  category: ModuleCategory;
  sortOrder: number;
}

/** Whether `pathname` falls under the module route (exact or nested). */
export function matchesRoute(route: string, pathname: string): boolean {
  return pathname === route || pathname.startsWith(`${route}/`);
}
