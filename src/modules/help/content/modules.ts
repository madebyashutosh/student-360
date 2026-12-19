import type { ModuleGuideContent } from "../types";

const NOT_VISIBLE = { problem: "The module is missing from my sidebar", fix: "It may be disabled, may not have pages yet, or your role may not include it. Check My access." };
const FORBIDDEN = { problem: "I am sent to the access-denied page", fix: "Your role lacks the permission, or the module is disabled. Ask an administrator, quoting the module name." };

const COMMON = ["static:how-access-works", "page:my-access"];

/** Limits and behaviour shared by both bulk imports; keep in step with IMPORT_LIMITS in `@/lib/import/types`. */
const IMPORT_RULES = [
  "Bulk import accepts Excel (.xlsx) files only: up to 1,000 data rows and 4 MB per file.",
  "Rows are imported in batches of 20 with a progress bar. Keep the dialog open until it finishes.",
  "Valid rows are imported even when other rows fail. Failed rows are never skipped silently: each is listed with the reason.",
  "Existing records are rejected, never updated. Import cannot be used to edit people already in Student 360.",
  "Every row goes through the same validation, permissions and audit logging as adding one person by hand.",
];

const IMPORT_FLOW = (noun: string, page: string) => [
  `Open ${page} and select Bulk add (next to Add ${noun}).`,
  "Select Download sample Excel. The file has a Data sheet with example rows (grey italic, delete them before importing) and an Instructions sheet describing every field.",
  "Fill in one person per row on the Data sheet. Columns marked * are required. Use the dropdowns where offered. Leave unused optional cells empty.",
  "Back in Bulk add, choose your .xlsx file. It is checked and a preview appears with valid and invalid counts.",
  "Fix any problems in your spreadsheet. Use Download error report for a CSV of the failed rows with their reasons, then choose another file to re-check. Use Show only rows with errors to focus on problem rows.",
  "When the preview looks right, select Import. Progress is shown as batches are processed; do not close the dialog.",
  "Review the summary of created and failed rows. Download the error report for failed rows, fix them and import that file again; rows that already exist will be rejected as duplicates.",
];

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
      "Department, program, section and semester are chosen from the configured institutional structure, never typed freely. Inactive entries cannot be given to a student, but a student who already has one keeps it.",
      "Changes to department, program, section or semester are kept as history, not overwritten.",
      "Other modules refer to students by id and never copy their data.",
      "Scope applies: own record, assigned students, department or all records depending on role.",
      "You can add students one at a time (Add student) or many at once from an Excel file (Bulk add). Both sit in the Students toolbar and use the same validation.",
      "Bulk add requires permission to create students. If your access is limited to certain departments, you can only import students into those departments.",
      ...IMPORT_RULES,
    ],
    usage: [
      {
        title: "Add one student or many",
        steps: ["To add a single student, select Add student, fill in the form and save.", "To add many students at once, use Bulk add as follows.", ...IMPORT_FLOW("student", "Students")],
        screenshot: { title: "Bulk add students", caption: "Previewing an Excel file before importing students.", alt: "The Bulk add dialog showing a preview of student rows with validation results" },
      },
      {
        title: "Fill in the student template",
        steps: [
          "Required: Full name, Login email (unique, used to sign in), Student ID (unique), Admission number (unique) and Admission year (four digits, 1990 up to next year).",
          "Optional: Department (name or code from the dropdown), Program, Section, Semester, Academic status, Account status, Date of birth, Gender, Personal email, Phone, Admission date.",
          "Dates must be written as YYYY-MM-DD, for example 2006-08-15. Phone numbers have 7–20 digits and may start with +.",
          "Guardian and Emergency contact: leave all four fields empty, or fill name, relationship and phone (email is optional).",
          "Account status: Invited (default) emails each student a link to set a password. Pending activation creates the account without sending anything; send invitations later from Users.",
          "Department, Program, Section and Semester must already be configured and active under Administration → Institutional Structure; import never creates them. A Program needs a Department, a Section needs a Program, and a Semester needs a Department. See Structure in student and academic records.",
        ],
      },
    ],
    errors: [
      NOT_VISIBLE,
      FORBIDDEN,
      { problem: "Bulk add says a row is a duplicate of another row in the file", fix: "Two rows share a login email, Student ID or admission number. Make each unique, or delete the repeated row." },
      { problem: "Bulk add says the email, Student ID or admission number already exists", fix: "That student is already in Student 360 and is never updated by import. Remove the row, or edit the existing student on their profile." },
      { problem: "Department \"…\" not found", fix: "Pick the department from the dropdown (name or code). Departments are not created by import." },
      { problem: "Program, Section or Semester is not an active entry of this department", fix: "Pick the value the template lists, or ask an administrator to add or reactivate it under Administration → Institutional Structure, then check the file again." },
      { problem: "Enter the date as YYYY-MM-DD", fix: "Rewrite the date such as 2006-08-15. Cells are text, so avoid locale formats like 15/08/2006." },
      { problem: "Missing required column or the file could not be read", fix: "Use the downloaded template without renaming or removing the header row, and save as .xlsx (not .xls or .csv)." },
      { problem: "The file has more than 1,000 rows or is over 4 MB", fix: "Split it into several files and import them one after another." },
      { problem: "You can only add students to departments within your access", fix: "Use a department you are assigned to, or ask an administrator to import those rows." },
    ],
    related: ["guide:structure-integration", "guide:academics-overview", "module:user-management", "static:glossary", ...COMMON],
  },
  academics: {
    summary: "Subjects, examinations, marks, results, SGPA / CGPA and backlogs for every student.",
    audience: "Administrators and examination staff manage it; faculty, mentors and HoD read within scope; students see their own published results.",
    rules: [
      "Imported and entered marks stay as drafts until someone with publish permission publishes them; only published results count towards SGPA, CGPA and backlogs.",
      "Published results are never edited in place. An administrator withdraws them (returning them to draft) so they can be corrected and republished.",
      "Students see only their own published results, read-only.",
      "By default, faculty, mentors and HoD cannot publish, import or withdraw; examination staff cannot withdraw results or change grading schemes.",
      "Subjects, examinations and imports all depend on the structure configured under Institutional Structure.",
      "The Academic Records guides explain each task step by step.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["guide:academics-overview", "guide:academics-marks-import", "guide:academics-publishing", "guide:academics-permissions", "role:EXAMINATION_STAFF", ...COMMON],
  },
  "academic-operations": {
    summary: "Lecture plans, semester calendars, auto-generated timetables, schedule changes and academic pace monitoring.",
    audience: "Academic coordinators who plan and schedule, faculty who conduct and record lectures, students who follow the timetable, and administrators.",
    rules: [
      "Required lectures come from the lecture plan; extra classes are tracked separately and never count towards the requirement unless a coordinator converts them.",
      "A generated timetable is a draft until published, and never overwrites published or completed sessions.",
      "Faculty can mark only their own lectures; students see their section's timetable, read-only.",
      "Every reschedule, cancellation and completion keeps the original schedule and is audited.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["guide:ao-overview", "guide:ao-plans", "guide:ao-calendar", "guide:ao-timetable", "guide:ao-progress", "guide:ao-changes", "role:ACADEMIC_COORDINATOR", ...COMMON],
  },
  attendance: {
    summary: "Session-wise attendance, percentages, configurable eligibility thresholds, imports and reports.",
    audience: "Faculty who record it, administrators who set thresholds, HoD who review it, and students who follow it.",
    rules: [
      "Attendance is recorded against submitted class sessions; present and late count as attended, absent and excused do not.",
      "Faculty can mark, import and correct attendance only for subjects and sections assigned to them. Administrators are not limited.",
      "Students see only their own attendance, read-only.",
      "Percentages are calculated, never typed. No threshold exists until an administrator saves one; until then students are not yet evaluated.",
      "Corrections keep the original status and a reason. Corrections, imports, exports and threshold changes are audited.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["guide:attendance-overview", "guide:attendance-faculty", "guide:attendance-import", "guide:attendance-eligibility", "guide:attendance-faq", "role:FACULTY", ...COMMON],
  },
  mentoring: {
    summary: "Mentor assignments, sessions, observations and follow-ups.",
    audience: "Mentors for assigned students; administrators; HoD for oversight.",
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
    summary: "Placement outcome records, verification and institutional reporting.",
    audience: "Placement staff; students for their own records; HoD / Dean for their department.",
    rules: [
      "This stores outcomes only: there are no recruiter accounts, job postings or applications.",
      "A student can have several offers; each is its own record, and the placed-student count counts each student once.",
      "Placement status (the outcome) and verification status (staff review) are separate.",
      "Package and offer documents are visible only to placement staff, administrators and the student themselves.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:PLACEMENT_STAFF", ...COMMON],
  },
  "recognition-conduct": {
    summary: "Positive recognition, badges and appreciation for students.",
    audience: "Staff who recognize students; HoD / Dean for their department; students for their own recognition; administrators who configure categories and badges.",
    rules: [
      "Recognition is positive and separate from conduct: the two have different permissions, documents and screens.",
      "Categories and badges are institutional configuration, managed by administrators; deactivated entries stay on existing records.",
      "Students see only their own active recognition; a withdrawn recognition is hidden from the student and leaves the statistics.",
      "Certificates are private and opened through short-lived links after an access check.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:FACULTY", "role:HOD_DEAN", ...COMMON],
  },
  conduct: {
    summary: "Confidential incident reports, student responses, reviews and formal decisions.",
    audience: "Administrators and HoD / Dean (department) as reviewing authorities; faculty who report incidents; students for matters shared with them.",
    sensitive: true,
    rules: [
      "A reported incident is an allegation. It is never a finding until an authorized reviewer records a decision.",
      "Nobody gets conduct records because of their role alone: reading, reviewing and deciding are separate permissions, and a person cannot decide a report they filed.",
      "A student is told about a matter only when a response is formally requested, and sees only the summary and evidence chosen for them. Responses are recorded with a time and never overwritten.",
      "Nothing is applied automatically: a formal warning or action is only a record. Marks, attendance, access and academic status are never changed.",
      "Every open of a case or document, and every change, is audit-logged. Statistics show counts only.",
    ],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: ["role:HOD_DEAN", ...COMMON],
  },
  reports: {
    summary: "Permission-aware reports and basic exports.",
    audience: "Faculty, HoD, examination and placement staff.",
    rules: ["Reports only include data within your scope.", "Export is a separate permission from View."],
    errors: [NOT_VISIBLE, FORBIDDEN],
    related: COMMON,
  },
  "institution-structure": {
    summary: "Configure schools, departments, programs, sections and semesters.",
    audience: "Administrators.",
    rules: [
      "Everything students, subjects, examinations and marks uploads refer to is configured here; nothing is built into the application.",
      "Schools contain departments; departments contain programs and semesters; programs contain sections (each with an admission year).",
      "Deactivate, do not delete: inactive entries disappear from new assignments but stay visible on existing records and history.",
      "Deactivate from the bottom up (sections, then programs, then departments, then schools); reactivate from the top down.",
      "Only entries nothing refers to can be deleted.",
      "Renaming a section updates current records; closed academic-mapping history keeps the name it had.",
      "Every change is written to the audit log.",
    ],
    errors: [FORBIDDEN],
    related: ["guide:structure-overview", "guide:structure-safeguards", "module:user-management", "module:academics"],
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
      "You can add users one at a time (Add user) or many at once from an Excel file (Bulk add). Both sit in the Users toolbar and use the same validation.",
      "Bulk add requires permission to create users. Student accounts cannot be imported here: use Students → Bulk add.",
      "Administrator accounts can only be imported by an administrator.",
      "Bulk add with account status Invited emails every user an invitation, so a large file sends many emails. Use Pending activation to create accounts without sending anything.",
      ...IMPORT_RULES,
    ],
    usage: [
      { title: "Find a user", steps: ["Open Users.", "Search by name, email or institutional ID, or filter by role, department, status and creation date.", "Use View to show or hide columns and the pager to change page size.", "Select a name to open the user's page."],
        screenshot: { title: "Users table", caption: "Search, filters, column visibility and pagination above and below the users table.", alt: "The users table with its toolbar and pager" } },
      { title: "Add a user", steps: ["To add one person, select Add user. To add many at once, use Bulk add (see below).", "Fill in name, institutional email, roles and the optional fields, then save.", "The user receives a link to choose a password."],
        screenshot: { title: "Add user", caption: "The Add user drawer on the Users page.", alt: "The Add user drawer with name, email, role and department fields" } },
      { title: "Act on several users", steps: ["Tick the rows you want.", "Choose a bulk action: Activate, Deactivate, Assign role, Resend invitation or Export selected.", "Confirm sensitive actions. Rows that cannot be changed are reported with a reason."] },
      { title: "Export users", steps: ["Apply any filters, then select Export. The file reflects the current filters."] },
      {
        title: "Bulk add many users from Excel",
        steps: IMPORT_FLOW("user", "Users"),
        screenshot: { title: "Bulk add users", caption: "Previewing an Excel file before importing users.", alt: "The Bulk add dialog showing a preview of user rows with validation results" },
      },
      {
        title: "Fill in the user template",
        steps: [
          "Required: Full name, Email (unique, used to sign in) and Roles.",
          "Roles: pick from the dropdown. Type several roles separated by commas, for example Faculty, Mentor. Student is not accepted.",
          "Optional: User ID (employee ID, unique when given), Department (name or code; required for HoD), Program, Section, Phone and Account status.",
          "Account status: Invited (default) sends each user an email to set a password. Pending activation creates the account without sending anything.",
        ],
      },
    ],
    errors: [
      { problem: "Creating a user says the email already exists", fix: "Accounts are unique by email. Search for the existing user instead." },
      { problem: "I cannot deactivate or demote an account", fix: "It is your own account or the last active administrator." },
      { problem: "Bulk add says Students are imported from Students → Bulk add", fix: "Remove the Student role from that row and import students with the Students template, which captures admission details." },
      { problem: "Bulk add says Unknown role", fix: "Choose the role name exactly as in the dropdown (for example Faculty). Separate several roles with commas." },
      { problem: "Only administrators can create administrator accounts", fix: "Ask an administrator to import that row, or remove the Administrator role." },
      { problem: "Bulk add says the email or User ID already exists, or is a duplicate of another row", fix: "Each email and User ID must be unique, both within the file and across Student 360. Existing users are never updated by import." },
      { problem: "Bulk add says the file is too large or has too many rows", fix: "Keep files to 1,000 rows and 4 MB, and split larger lists into several files." },
      { problem: "A user did not receive their invitation", fix: "Use Resend invitation. If your deployment has no email transport connected, links are not delivered." },
      FORBIDDEN,
    ],
    related: ["role:ADMINISTRATOR", "module:students", "module:module-management", "module:audit-logs"],
  },
  "subject-management": {
    summary: "The universal subject catalogue, where each subject is offered, and versioned lecture plans.",
    audience: "Academic coordinators and examination staff who maintain subjects, faculty and HoD who read them, and administrators.",
    rules: [
      "A subject is one institution-wide record; where it is taught is a separate offering (department, semester, optionally program, section and year).",
      "Subject codes are unique across the institution, ignoring case.",
      "A subject in use is archived, not deleted; the usage summary shows what refers to it first.",
      "A published lecture plan version is never edited: create a new version, then publish it. The previous published version is archived.",
      "Catalogue and plan changes need the matching department scope in addition to the module permission, and are audited.",
    ],
    usage: [
      { title: "Add a subject", steps: ["Open Subject Management, Subject Catalogue, then New subject.", "Enter code, name, category, credits and typical semester.", "The first offering is created for the home department."] },
      { title: "Offer a subject elsewhere", steps: ["Open the subject, Subject Offerings tab, then Add offering.", "Choose department and semester, and optionally narrow to a program, section or year."] },
      { title: "Revise a lecture plan", steps: ["Open the subject, Lecture Plans tab, then New version.", "Edit the draft topics and publish it with a change summary."] },
    ],
    errors: [NOT_VISIBLE, FORBIDDEN, { problem: "I cannot edit a published plan", fix: "Published versions are history. Create a new version from it." }],
    related: ["guide:ao-plans", ...COMMON],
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
      { title: "Change what a role can do", steps: ["Open Access Control, Permissions tab.", "In a module's row choose No access, View only, Create / edit or Full management for the role.", "Only actions that fit the module are offered."],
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
    rules: ["Institutional settings are not built yet. Schools, departments, programs, sections and semesters are managed today in Institutional Structure."],
    errors: [NOT_VISIBLE],
    related: ["guide:structure-overview", "role:ADMINISTRATOR"],
  },
  verification: {
    summary: "One place to see records that wait for an institutional decision across Events & Achievements and Placement Records.",
    audience: "Reviewers: Administrators, HoD / Dean, Faculty, Events Coordinators and Placement Staff, within the students they may verify.",
    sensitive: true,
    rules: [
      "Counts come from the records themselves and are limited to the students you are allowed to verify.",
      "Pending, Verified, Rejected and Correction requested mean the same in every module.",
      "Decisions are made in each module's own review screen; this page only shows status and links to it.",
      "Conduct cases and records that need no verification (recognition, marks, attendance) never appear here.",
    ],
    usage: [{ title: "Find records to review", steps: ["Open Verification.", "Filter by module, department, batch, status, source or submission date.", "Select a record to open it in its own module and decide there."] }],
    errors: [NOT_VISIBLE],
    related: ["module:events", "module:placements", "module:audit-logs"],
  },
  "audit-logs": {
    summary: "A read-only, append-only history of sign-ins, record changes, verification decisions and sensitive access.",
    audience: "Administrators.",
    sensitive: true,
    rules: [
      "Entries record the actor, action, target, time and a summary of the change.",
      "Passwords, reset tokens and other secrets are never stored.",
      "Nobody can edit or delete entries, and opening the audit log is itself recorded.",
      "Department-scoped viewers see only their own departments' staff activity, without change details or access and conduct entries.",
    ],
    usage: [
      { title: "Review changes", steps: ["Open Audit Logs.", "Search the summary, or filter by module, action, actor, record ID and date range.", "Page through older entries."],
        screenshot: { title: "Audit logs", caption: "Searching and paging through the audit trail.", alt: "The audit logs table with search, action filter and pagination" } },
    ],
    errors: [FORBIDDEN],
    related: ["module:user-management", "module:module-management"],
  },
};
