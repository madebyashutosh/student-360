import type { ModuleGuideContent } from "../types";

const NOT_VISIBLE = { problem: "The module is missing from my sidebar", fix: "It may be disabled, may not have pages yet, or your role may not include it. Check My access." };
const FORBIDDEN = { problem: "I am sent to the access-denied page", fix: "Your role lacks the permission, or the module is disabled. Ask an administrator, quoting the module name." };

const COMMON = ["static:how-access-works", "page:my-access"];

/**
 * Written guidance per module, keyed by the module registry key. Names, routes, available actions
 * and availability come live from the registry; only prose lives here. Modules without pages
 * describe intent and rules, never click-by-click steps.
 */
export const MODULE_GUIDES: Record<string, ModuleGuideContent> = {
  dashboard: {
    summary: "The landing page for your role. It lists the modules you can open and links straight to them.",
    audience: "Everyone who signs in.",
    rules: [
      "Each role has its own dashboard, and you can open only the dashboards of roles you hold.",
      "The default destination after sign-in is chosen from your roles; with several roles the most senior one wins.",
      "The Dashboard module cannot be disabled.",
    ],
    usage: [
      { title: "Use your dashboard", steps: ["Sign in. You land on your role's dashboard.", "Select any module in the Your modules list to open it.", "Use the sidebar to return later."] },
    ],
    errors: [{ problem: "I am sent to access-denied from another role's dashboard", fix: "Dashboards are role-specific. Use your own dashboard from the sidebar." }, FORBIDDEN],
    related: ["static:getting-started", ...COMMON],
  },
  students: {
    summary: "Unified student profiles with enrolment and institutional identity, kept from admission to graduation.",
    audience: "Administrators, staff within their scope, and students for their own profile.",
    sensitive: true,
    rules: [
      "Every student has an internal id and a separate unique institutional ID.",
      "Changes to batch, division or semester are kept as history, not overwritten.",
      "Other modules refer to students by id and never copy their data.",
      "Scope applies: own record, assigned students, department or all records depending on role.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["static:glossary", ...COMMON],
  },
  academics: {
    summary: "Marks, results and academic history.",
    audience: "Examination staff, faculty, mentors and HoD / Dean within scope; students for their own results.",
    rules: ["Records can require approval before they count as final.", "Marks are imported and corrected by authorised staff only.", "Students see their own records read-only."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:EXAMINATION_STAFF", ...COMMON],
  },
  attendance: {
    summary: "Attendance tracking and eligibility.",
    audience: "Faculty who maintain it, and students and mentors who follow it.",
    rules: ["Faculty maintain attendance for students in their scope.", "Students see only their own attendance."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:FACULTY", ...COMMON],
  },
  mentoring: {
    summary: "Mentor assignments, sessions, observations and follow-ups.",
    audience: "Mentors for assigned students; administrators; HoD / Dean for oversight.",
    sensitive: true,
    rules: ["Mentors access only students assigned to them.", "Mentoring notes are confidential and not shared beyond authorised roles."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:MENTOR", ...COMMON],
  },
  events: {
    summary: "Events, participation and verified achievements.",
    audience: "Events coordinators; students who submit achievements; reviewers who verify them.",
    rules: ["An achievement is pending verification until an authorised reviewer approves it.", "Only verified achievements count as verified records."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:EVENTS_COORDINATOR", "static:glossary", ...COMMON],
  },
  placements: {
    summary: "Basic placement and internship records.",
    audience: "Placement staff; students for their own records; HoD / Dean for oversight.",
    rules: ["This stores records only: there are no recruiter accounts, job postings or applications."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:PLACEMENT_STAFF", ...COMMON],
  },
  "recognition-conduct": {
    summary: "Recognition for achievement and restricted conduct records.",
    audience: "HoD / Dean and administrators for conduct; staff who record recognition; students for their own recognition.",
    sensitive: true,
    rules: [
      "Conduct records are limited to administrators and HoD / Dean.",
      "Access to conduct records is audit-logged.",
      "Students never see another student's recognition or conduct.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:HOD_DEAN", ...COMMON],
  },
  reports: {
    summary: "Permission-aware reports and basic exports.",
    audience: "Faculty, HoD / Dean, examination and placement staff.",
    rules: ["Reports only include data within your scope.", "Export is a separate permission from View."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: COMMON,
  },
  "user-management": {
    summary: "Create and manage accounts, role assignments and account status.",
    audience: "Administrators.",
    sensitive: true,
    rules: [
      "Accounts are created by invitation: no password is ever set or shown by an administrator.",
      "Emails must be unique; creating a duplicate is refused.",
      "You cannot deactivate, suspend or demote yourself, and the last active administrator is protected.",
      "Only administrators can assign or change the Administrator role.",
      "Deactivating or suspending signs the user out everywhere immediately.",
      "Every change is written to the audit log.",
    ],
    usage: [
      { title: "Find a user", steps: ["Open Users.", "Search by name, email or institutional ID, or filter by role, department, status and creation date.", "Use View to show or hide columns and the pager to change page size.", "Select a name to open the user's page."],
        screenshot: { title: "Users table", caption: "Search, filters, column visibility and pagination above and below the users table.", alt: "The users table with its toolbar and pager" } },
      { title: "Add a user", steps: ["Select Add user.", "Fill in name, institutional email, roles and the optional fields, then save.", "The user receives a link to choose a password."],
        screenshot: { title: "Add user", caption: "The Add user drawer on the Users page.", alt: "The Add user drawer with name, email, role and department fields" } },
      { title: "Act on several users", steps: ["Tick the rows you want.", "Choose a bulk action: Activate, Deactivate, Assign role, Resend invitation or Export selected.", "Confirm sensitive actions. Rows that cannot be changed are reported with a reason."] },
      { title: "Export users", steps: ["Apply any filters, then select Export. The file reflects the current filters."] },
    ],
    errors: [
      { problem: "Creating a user says the email already exists", fix: "Accounts are unique by email. Search for the existing user instead." },
      { problem: "I cannot deactivate or demote an account", fix: "It is your own account or the last active administrator." },
      { problem: "A user did not receive their invitation", fix: "Use Resend invitation. If your deployment has no email transport connected, links are not delivered." },
      FORBIDDEN,
    ],
    related: ["role:ADMINISTRATOR", "module:module-management", "module:audit-logs"],
  },
  "module-management": {
    summary: "Enable modules and configure which roles can use them and what each role may do.",
    audience: "Administrators.",
    sensitive: true,
    rules: [
      "Permissions are stored per role and read on every request; changes apply immediately.",
      "Administrator permissions are fixed.",
      "Core modules cannot be disabled.",
      "A disabled module is unavailable to everyone, including by direct URL or API call.",
      "Module permissions never override scope over student data.",
      "There are no per-user permission overrides; assign roles instead.",
    ],
    usage: [
      { title: "Change what a role can do", steps: ["Open Modules & Permissions, Permission matrix tab.", "In a module's row choose No access, View only, Create / edit or Full management for the role.", "Only actions that fit the module are offered."],
        screenshot: { title: "Permission matrix", caption: "Choosing an access level for a role in the permission matrix.", alt: "The permission matrix with access levels per module and role" } },
      { title: "Restore defaults", steps: ["Choose Restore preset on the role's column and confirm."] },
      { title: "Enable or disable a module", steps: ["Open the Module registry tab.", "Switch Enabled, and confirm when disabling."] },
      { title: "Compare roles", steps: ["Open Help & documentation, Roles & Permissions comparison for a read-only live matrix."] },
    ],
    errors: [
      { problem: "I cannot disable a module", fix: "It is a core module." },
      { problem: "I cannot reduce Administrator access", fix: "Administrator permissions are fixed so administration cannot be locked out." },
      FORBIDDEN,
    ],
    related: ["page:roles-permissions", "static:how-access-works", "module:audit-logs"],
  },
  settings: {
    summary: "Institution-wide configuration.",
    audience: "Administrators.",
    sensitive: true,
    rules: ["Institutional settings are not built yet. Departments are currently created by the technical team through the database seed."],
    errors: [NOT_VISIBLE],
    related: ["role:ADMINISTRATOR"],
  },
  "audit-logs": {
    summary: "A read-only history of administrative changes.",
    audience: "Administrators.",
    sensitive: true,
    rules: [
      "Entries record the actor, action, target, time and a summary of the change.",
      "Passwords, reset tokens and other secrets are never stored.",
      "Nobody can edit or delete entries.",
    ],
    usage: [
      { title: "Review changes", steps: ["Open Audit Logs.", "Search the summary, actor or target, or filter by action.", "Page through older entries."],
        screenshot: { title: "Audit logs", caption: "Searching and paging through the audit trail.", alt: "The audit logs table with search, action filter and pagination" } },
    ],
    errors: [FORBIDDEN],
    related: ["module:user-management", "module:module-management"],
  },
};
