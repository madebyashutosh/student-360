import { ROLE_GRANTS } from "@/lib/permissions/grants";
import type { Permission } from "@/lib/permissions/types";
import { ACTIONS, type ModuleAction, type ModuleCategory, type Role } from "./shared";

export interface ModuleDefinition {
  key: string;
  name: string;
  /** Shorter label for the sidebar. */
  navLabel?: string;
  description: string;
  /** Lucide icon name; resolved in the UI layer. */
  icon: string;
  route: string;
  category: ModuleCategory;
  sortOrder: number;
  /** Core modules cannot be disabled. */
  isCore?: boolean;
  /** When set, the sidebar entry is hidden from roles that hold none of these grants (leftover stored permissions cannot expose it). */
  navGrants?: Permission[];
  /** Only modules with real pages appear in navigation. */
  implemented: boolean;
  actions: ModuleAction[];
}

const V: ModuleAction[] = ["VIEW"];

/** Whether any of the roles holds one of the module's navigation grants (always true when none are declared). */
export function rolesHoldNavGrant(roles: Role[], moduleKey: string): boolean {
  const needed = MODULE_BY_KEY.get(moduleKey)?.navGrants;
  return !needed || roles.some((r) => ROLE_GRANTS[r].some((g) => needed.includes(g.permission)));
}

export const MODULE_DEFINITIONS: ModuleDefinition[] = [
  {
    key: "dashboard",
    name: "Dashboard",
    description: "Role-specific landing page with an overview of the user's workspace.",
    icon: "LayoutDashboard",
    route: "/dashboard",
    category: "STUDENT_OPERATIONS",
    sortOrder: 10,
    isCore: true,
    implemented: true,
    actions: V,
  },
  {
    key: "students",
    name: "Student Management",
    description: "Unified student profiles, enrolment and institutional identity.",
    icon: "GraduationCap",
    route: "/students",
    category: "STUDENT_OPERATIONS",
    sortOrder: 20,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "EXPORT", "MANAGE"],
  },
  {
    key: "subject-management",
    name: "Subject Management",
    description: "Universal subject catalogue, subject offerings and versioned lecture plans.",
    icon: "Library",
    route: "/subjects",
    category: "ACADEMIC_OPERATIONS",
    sortOrder: 26,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "MANAGE"],
  },
  {
    key: "academics",
    name: "Academic Records",
    description: "Marks, results and academic history.",
    icon: "BookOpenCheck",
    route: "/academics",
    category: "ACADEMIC_OPERATIONS",
    sortOrder: 30,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "EXPORT", "APPROVE", "MANAGE"],
  },
  {
    key: "attendance",
    name: "Attendance",
    description: "Attendance tracking and eligibility.",
    icon: "CalendarCheck",
    route: "/attendance",
    category: "ACADEMIC_OPERATIONS",
    sortOrder: 40,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "EXPORT", "MANAGE"],
  },
  {
    key: "academic-operations",
    name: "Lecture Planning & Calendar",
    navLabel: "Lecture Planning",
    description: "Academic calendars, lecture plans, semester timetables, schedule changes and academic progress monitoring.",
    icon: "ClipboardList",
    route: "/academic-operations",
    category: "ACADEMIC_OPERATIONS",
    sortOrder: 27,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "APPROVE", "MANAGE"],
  },
  {
    key: "mentoring",
    name: "Mentoring",
    description: "Mentor assignments, sessions and notes.",
    icon: "Users",
    route: "/mentoring",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 50,
    implemented: true,
    navGrants: ["mentoring:read", "mentoring:refer"],
    actions: ["VIEW", "CREATE", "EDIT", "MANAGE"],
  },
  {
    key: "events",
    name: "Events & Achievements",
    description: "Events, participation and verified achievements.",
    icon: "Trophy",
    route: "/events",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 60,
    implemented: true,
    navGrants: ["achievement:read", "achievement:submit"],
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "MANAGE"],
  },
  {
    key: "placements",
    name: "Placement Records",
    description: "Basic placement outcome records, verification and reporting.",
    icon: "Briefcase",
    route: "/placements",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 70,
    implemented: true,
    navGrants: ["placement:read"],
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "APPROVE", "EXPORT", "MANAGE"],
  },
  {
    // The key predates the split into Recognition and Conduct and is kept so stored permissions and the profile tab keep working.
    key: "recognition-conduct",
    name: "Student Recognition",
    navLabel: "Recognition",
    description: "Positive recognition, badges and appreciation for students.",
    icon: "Award",
    route: "/recognition",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 80,
    implemented: true,
    navGrants: ["recognition:read", "recognition:write"],
    actions: ["VIEW", "CREATE", "EDIT", "DELETE", "MANAGE"],
  },
  {
    key: "conduct",
    name: "Conduct Records",
    description: "Confidential incident reports, student responses, reviews and formal decisions. Restricted; every access is audited.",
    icon: "ShieldAlert",
    route: "/conduct",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 85,
    implemented: true,
    // Students are deliberately absent: they reach only the cases shared with them, from their own profile.
    navGrants: ["conduct:report", "conduct:read", "conduct:review", "conduct:decide"],
    actions: ["VIEW", "CREATE", "EDIT", "APPROVE", "MANAGE"],
  },
  {
    key: "reports",
    name: "Reports & Analytics",
    description: "Permission-aware reports and basic exports.",
    icon: "BarChart3",
    route: "/reports",
    category: "STUDENT_DEVELOPMENT",
    sortOrder: 90,
    implemented: false,
    actions: ["VIEW", "EXPORT", "MANAGE"],
  },
  {
    key: "user-management",
    name: "User Management",
    description: "Create and manage user accounts, role assignments and account status.",
    icon: "UserCog",
    route: "/admin/users",
    category: "ADMINISTRATION",
    sortOrder: 100,
    isCore: true,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "EXPORT", "MANAGE"],
  },
  {
    key: "institution-structure",
    name: "Institutional Structure",
    description: "Schools, departments, programs, sections and semesters.",
    icon: "Network",
    route: "/admin/structure",
    category: "ADMINISTRATION",
    sortOrder: 105,
    implemented: true,
    actions: ["VIEW", "CREATE", "EDIT", "MANAGE"],
  },
  {
    key: "module-management",
    name: "Access Control",
    description: "Roles, permissions, modules and role assignments.",
    icon: "ShieldCheck",
    route: "/admin/access",
    category: "ADMINISTRATION",
    sortOrder: 110,
    isCore: true,
    implemented: true,
    actions: ["VIEW", "EDIT", "MANAGE"],
  },
  {
    key: "settings",
    name: "Institutional Settings",
    description: "Institution-wide configuration.",
    icon: "Settings",
    route: "/admin/settings",
    category: "ADMINISTRATION",
    sortOrder: 120,
    implemented: false,
    actions: ["VIEW", "EDIT", "MANAGE"],
  },
  {
    key: "verification",
    name: "Verification Centre",
    navLabel: "Verification",
    description: "Records awaiting institutional verification across modules, with a read-only view of verification authorities.",
    icon: "BadgeCheck",
    route: "/verification",
    category: "GOVERNANCE",
    sortOrder: 125,
    implemented: true,
    // Hidden from roles that hold no verify grant, so leftover stored permissions cannot expose it.
    navGrants: ["achievement:verify", "placement:verify"],
    actions: V,
  },
  {
    key: "audit-logs",
    name: "Audit Logs",
    description: "Read-only history of administrative changes.",
    icon: "ScrollText",
    route: "/admin/audit-logs",
    category: "GOVERNANCE",
    sortOrder: 130,
    isCore: true,
    implemented: true,
    actions: ["VIEW", "EXPORT"],
  },
];

export const MODULE_BY_KEY = new Map(MODULE_DEFINITIONS.map((m) => [m.key, m]));

type Preset = Record<string, ModuleAction[]>;

const FULL: ModuleAction[] = [...ACTIONS];
const EDIT_LEVEL: ModuleAction[] = ["VIEW", "CREATE", "EDIT"];

/**
 * Starting permissions per role. Applied to new modules and via "Reset to preset";
 * enforcement always reads the stored RolePermission rows, never this table.
 * Data scope (own / assigned / department) is enforced separately by `can()`.
 */
export const ROLE_PRESETS: Record<Role, Preset> = {
  ADMINISTRATOR: Object.fromEntries(MODULE_DEFINITIONS.map((m) => [m.key, m.actions])),
  STUDENT: {
    "academic-operations": V,
    "subject-management": V,
    dashboard: V,
    students: V,
    academics: V,
    attendance: V,
    events: ["VIEW", "CREATE"],
    placements: V,
    "recognition-conduct": V,
    conduct: V,
  },
  FACULTY: {
    "academic-operations": ["VIEW", "EDIT"],
    "subject-management": V,
    dashboard: V,
    students: V,
    academics: V,
    attendance: EDIT_LEVEL,
    events: ["VIEW", "CREATE", "APPROVE"],
    verification: V,
    mentoring: ["VIEW", "CREATE"],
    "recognition-conduct": ["VIEW", "CREATE", "EDIT"],
    conduct: ["VIEW", "CREATE"],
    reports: V,
  },
  MENTOR: {
    dashboard: V,
    students: V,
    academics: V,
    attendance: V,
    mentoring: EDIT_LEVEL,
    events: V,
    "recognition-conduct": ["VIEW", "CREATE", "EDIT"],
  },
  EXAMINATION_STAFF: {
    "subject-management": ["VIEW", "CREATE", "EDIT"],
    dashboard: V,
    students: V,
    academics: FULL,
    attendance: V,
    reports: V,
  },
  EVENTS_COORDINATOR: {
    dashboard: V,
    students: V,
    events: FULL,
    verification: V,
    "recognition-conduct": ["VIEW", "CREATE", "EDIT"],
  },
  PLACEMENT_STAFF: {
    dashboard: V,
    students: V,
    placements: FULL,
    verification: V,
    reports: V,
  },
  ACADEMIC_COORDINATOR: {
    dashboard: V,
    students: V,
    academics: V,
    attendance: V,
    "academic-operations": FULL,
    "subject-management": FULL,
    reports: V,
  },
  HOD_DEAN: {
    "academic-operations": V,
    "subject-management": V,
    dashboard: V,
    students: ["VIEW", "EXPORT"],
    academics: V,
    attendance: ["VIEW", "EXPORT"],
    mentoring: V,
    events: ["VIEW", "APPROVE"],
    verification: V,
    placements: V,
    "recognition-conduct": ["VIEW", "CREATE", "EDIT"],
    conduct: ["VIEW", "CREATE", "EDIT", "APPROVE"],
    reports: ["VIEW", "EXPORT"],
  },
};

/** Preset rows for one role, restricted to actions the module actually offers. */
export function presetFor(role: Role, moduleKey: string): ModuleAction[] {
  const def = MODULE_BY_KEY.get(moduleKey);
  const wanted = ROLE_PRESETS[role][moduleKey] ?? [];
  return def ? wanted.filter((a) => def.actions.includes(a)) : [];
}

/** Extra sidebar entries for pages that belong to a module and share its permissions. */
export const EXTRA_NAV: { moduleKey: string; key: string; name: string; icon: string; route: string; sortOrder: number }[] = [
  { moduleKey: "academic-operations", key: "academic-calendar", name: "Academic Calendar", icon: "CalendarRange", route: "/academic-operations/calendar", sortOrder: 25 },
];

/** Routes that moved; they redirect to the new page but must keep resolving to the owning module. */
export const LEGACY_ROUTES: { moduleKey: string; route: string }[] = [
  { moduleKey: "module-management", route: "/admin/modules" },
  { moduleKey: "module-management", route: "/admin/roles" },
];

const ROUTE_TABLE = [
  ...MODULE_DEFINITIONS.map((m) => ({ key: m.key, route: m.route })),
  ...EXTRA_NAV.map((e) => ({ key: e.moduleKey, route: e.route })),
  ...LEGACY_ROUTES.map((e) => ({ key: e.moduleKey, route: e.route })),
];

/** Module that owns `pathname` (longest route match), or undefined for unregistered paths. */
export function moduleKeyForPath(pathname: string): string | undefined {
  return ROUTE_TABLE.filter((r) => pathname === r.route || pathname.startsWith(`${r.route}/`)).sort(
    (a, b) => b.route.length - a.route.length,
  )[0]?.key;
}
