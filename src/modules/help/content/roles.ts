import type { Role } from "@/modules/access/shared";
import type { RoleGuideContent } from "../types";

const CANT_SEE: RoleGuideContent["troubleshooting"][number] = {
  problem: "A module I expect is missing from the sidebar",
  fix: "Open My access. A module is hidden when it is disabled, has no pages yet, or your role does not include it. Ask an administrator if your role should have it.",
};

/**
 * Written guidance per role. Role names, available modules, actions and scope are NOT written here;
 * the guide pages read them live from the role registry and stored permissions.
 */
export const ROLE_GUIDES: Record<Role, RoleGuideContent> = {
  ADMINISTRATOR: {
    overview:
      "Administrators run the platform: they create accounts, assign roles, decide which modules exist and which roles may use them, and review the audit trail. Administrator permissions are fixed and cannot be reduced.",
    responsibilities: [
      "Create and maintain user accounts and role assignments.",
      "Activate, suspend or deactivate accounts and revoke sessions.",
      "Enable or disable modules and configure role permissions.",
      "Review the audit log for administrative changes.",
    ],
    restrictions: [
      "You cannot deactivate, suspend or revoke your own account, or remove your own Administrator role.",
      "The last active administrator is protected from removal or deactivation.",
      "Core modules (Dashboard, User Management, Module & Permission Management, Audit Logs) cannot be disabled.",
      "A disabled module is unavailable to you too.",
    ],
    workflows: [
      {
        title: "Create a user",
        moduleKey: "user-management",
        steps: [
          "Open Users and select Add user.",
          "Enter the full name and institutional email, then pick one or more roles.",
          "Set the department / school, batch, division, institutional ID, phone and account status where they apply.",
          "Save. No password is set: the user receives a link to choose one, valid for 72 hours.",
        ],
        screenshot: { title: "Add user", caption: "The Add user drawer on the Users page.", alt: "The Add user drawer with name, email, role and department fields" },
      },
      {
        title: "Assign or change roles",
        moduleKey: "user-management",
        steps: [
          "Open the user from the Users table, or select rows and use Assign role for several users at once.",
          "Select Edit, tick the roles the person should hold and save.",
          "The change applies on their next request and is written to the audit log.",
        ],
      },
      {
        title: "Activate, suspend or deactivate an account",
        moduleKey: "user-management",
        steps: [
          "Open the row actions menu in the Users table, or the actions on the user's page.",
          "Choose Activate, Suspend or Deactivate and confirm.",
          "Suspending or deactivating signs the person out everywhere immediately.",
        ],
      },
      {
        title: "Resend an invitation, reset a password or revoke sessions",
        moduleKey: "user-management",
        steps: [
          "Open the user's page or row actions.",
          "Choose Resend invitation, Send password reset or Revoke sessions and confirm.",
          "The user receives a single-use link; you never see or set their password.",
        ],
      },
      {
        title: "Manage application modules",
        moduleKey: "module-management",
        steps: [
          "Open Modules & Permissions and switch to the Module registry tab.",
          "Use the Enabled switch to turn a module on or off, and In navigation to show or hide it in the sidebar.",
          "Disabling asks for confirmation, because the module becomes unreachable for everyone, including direct links and API calls.",
        ],
      },
      {
        title: "Configure permissions",
        moduleKey: "module-management",
        steps: [
          "Open Modules & Permissions and stay on the Permission matrix tab.",
          "For each module and role choose No access, View only, Create / edit or Full management.",
          "Use Restore preset on a role's column to return it to the built-in defaults.",
          "Changes apply on the next request; there is no cache to refresh.",
        ],
        screenshot: { title: "Permission matrix", caption: "Choosing an access level for a role in the permission matrix.", alt: "The permission matrix with access levels per module and role" },
      },
      {
        title: "Review audit logs",
        moduleKey: "audit-logs",
        steps: [
          "Open Audit Logs.",
          "Search or filter by action, then read who changed what and when.",
          "Entries are read-only and never contain passwords or tokens.",
        ],
        screenshot: { title: "Audit logs", caption: "Searching and paging through the audit trail.", alt: "The audit logs table with search, action filter and pagination" },
      },
    ],
    faqs: [
      { q: "Can I give one person extra permissions?", a: "Not individually. Permissions belong to roles. Assign the person an additional role instead." },
      { q: "Do invitation emails always arrive?", a: "Only if your deployment has an email transport connected. Without one nothing is delivered in production, so a technical administrator must configure it." },
      { q: "Does module access let someone read every student record?", a: "No. Record-level scope still applies, such as department or assigned students." },
    ],
    troubleshooting: [
      { problem: "I cannot deactivate an account", fix: "You cannot change your own account, and the last active administrator is protected. Add another administrator first." },
      { problem: "I cannot disable a module", fix: "Core modules stay enabled so administration cannot be locked out." },
      CANT_SEE,
    ],
  },

  STUDENT: {
    overview:
      "Students have a personal view of their own information: profile, academic records, attendance, achievements and placement details where those modules apply to them.",
    responsibilities: [
      "Keep your profile details accurate.",
      "Submit achievements and follow their verification.",
      "Check your records and report mistakes to the relevant staff.",
    ],
    restrictions: [
      "You can see only your own records, never another student's.",
      "Conduct and audit information is not available to students.",
    ],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Use the module list or the sidebar to open what is available to you."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access.", "Review each module, the actions you hold and any restrictions."] },
      { title: "View your profile", moduleKey: "students", planned: "You will open your unified student profile from the Student Management module." },
      { title: "View academic records", moduleKey: "academics", steps: ["Open Academic Records (or the Academics tab of your profile).", "Check Overview for CGPA, latest SGPA and standing, then Semester Results and Backlogs.", "Only published results are shown, read-only. See Academic Records overview in Help for what each figure means."] },
      { title: "Check attendance", moduleKey: "attendance", steps: ["Open Attendance (or the Attendance tab of your profile); you land on your own attendance.", "Pick a semester to see attended / conducted sessions, percentage, the required threshold and eligibility for each subject.", "See Student attendance guide in Help for what each status means. Attendance is read-only for you."] },
      { title: "Submit an achievement and track verification", moduleKey: "events", planned: "You will submit achievements in Events & Achievements and see whether each is pending verification or verified." },
      { title: "View placement information", moduleKey: "placements", planned: "You will see your own placement records, where applicable." },
    ],
    faqs: [
      { q: "Can I change my own marks or attendance?", a: "No. Those records are maintained by authorised staff; you can only view them." },
      { q: "Who do I contact about a wrong record?", a: "The staff member or office that maintains it, or your administrator." },
    ],
    troubleshooting: [
      { problem: "I cannot sign in", fix: "Use Forgot password, or ask an administrator whether your account is active." },
      CANT_SEE,
    ],
  },

  FACULTY: {
    overview:
      "Teachers and faculty work with the students within their responsibility: academic information, attendance and conduct observations inside their department.",
    responsibilities: [
      "Maintain attendance for your classes.",
      "Review academic information for students within your scope.",
      "Review achievements within your department.",
    ],
    restrictions: [
      "Student data is limited to your department.",
      "Confidential mentoring notes and conduct records are not visible to faculty.",
    ],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access.", "The Scope column shows how far each permission reaches."] },
      { title: "Find your students", moduleKey: "students", planned: "You will search students in Student Management, limited to your department." },
      { title: "View academic information", moduleKey: "academics", steps: ["Open Academic Records for the cohort dashboard, or open a student and choose the Academics tab.", "Filter the dashboard by school, department, batch, division and semester.", "By default faculty can read results but not import, publish or edit them."] },
      { title: "Maintain attendance", moduleKey: "attendance", steps: ["Open Attendance > Mark attendance and choose the academic context, subject and date.", "Mark students, save a draft if needed, then review and submit.", "Correct a submitted session by opening it and choosing Correct with a reason; or use Bulk import.", "You can only record subjects assigned to you; see Marking attendance guide in Help."] },
      { title: "Follow student progress", moduleKey: "reports", planned: "You will see reports limited to your scope." },
    ],
    faqs: [
      { q: "Why can't I open a student from another department?", a: "Scope limits you to your own department, regardless of module permissions." },
    ],
    troubleshooting: [CANT_SEE],
  },

  MENTOR: {
    overview:
      "Mentors support the students assigned to them: they follow progress and keep mentoring sessions, observations and follow-ups.",
    responsibilities: [
      "Meet assigned students and record observations.",
      "Track follow-up actions until they are done.",
      "Escalate concerns to the right staff.",
    ],
    restrictions: [
      "You can open only students assigned to you; unassigned students are not accessible even by URL.",
      "Mentoring notes are confidential to the mentoring relationship and authorised administrators.",
    ],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access.", "Mentoring appears with the scope that applies to you."] },
      { title: "View assigned students", moduleKey: "students", planned: "You will see the students assigned to you in Student Management." },
      { title: "Record a mentoring observation", moduleKey: "mentoring", planned: "You will log sessions and observations for assigned students." },
      { title: "Maintain follow-ups", moduleKey: "mentoring", planned: "You will track follow-up actions and their status." },
      { title: "View mentoring history", moduleKey: "mentoring", planned: "You will review earlier sessions for each assigned student." },
    ],
    faqs: [
      { q: "A student is missing from my list", a: "Mentor assignments are managed by administrators; ask them to confirm the assignment." },
    ],
    troubleshooting: [CANT_SEE],
  },

  EXAMINATION_STAFF: {
    overview: "Examination staff maintain marks and results and keep academic records accurate.",
    responsibilities: ["Import and correct marks.", "Publish results.", "Keep academic history consistent."],
    restrictions: [
      "Your access focuses on academic records; attendance is view-only within your department; mentoring, conduct and administration are outside this role unless an administrator extends it.",
    ],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access."] },
      { title: "Import and publish marks", moduleKey: "academics", steps: ["Create the examination under Examinations & publishing.", "Upload the marks file under Marks upload; fix invalid rows; import. Valid rows become drafts.", "Select Review & publish on the examination, check the summary and publish.", "To correct a published result, ask an administrator to withdraw the examination results; then fix the drafts and publish again."] },
    ],
    faqs: [{ q: "Can I change a mark after publishing?", a: "Not directly. An administrator must first withdraw the published results (this returns them to draft); then the draft can be edited and republished." }],
    troubleshooting: [CANT_SEE],
  },

  EVENTS_COORDINATOR: {
    overview: "Events coordinators run events and verify the achievements students submit.",
    responsibilities: ["Create and manage events.", "Review and verify student achievements.", "Recognise outstanding participation."],
    restrictions: ["Your access covers events and achievements; academic and conduct records are not part of this role."],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access."] },
      { title: "Create an event", moduleKey: "events", planned: "You will create events and record participation." },
      { title: "Verify achievements", moduleKey: "events", planned: "You will review pending achievements and mark them verified." },
    ],
    faqs: [{ q: "What does verified mean?", a: "A reviewer with approval rights has confirmed the record. See the glossary." }],
    troubleshooting: [CANT_SEE],
  },

  PLACEMENT_STAFF: {
    overview: "Placement staff maintain basic placement and internship records for students.",
    responsibilities: ["Create and update placement records.", "Keep records accurate and export where permitted."],
    restrictions: ["This is a records module, not a recruiting portal: there are no recruiter accounts or job applications."],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access."] },
      { title: "Manage placement records", moduleKey: "placements", planned: "You will add and update placement records for students." },
    ],
    faqs: [{ q: "Can students apply for jobs here?", a: "No. Student 360 only stores basic placement records." }],
    troubleshooting: [CANT_SEE],
  },

  ACADEMIC_COORDINATOR: {
    overview: "Academic coordinators plan each subject's lectures, configure the semester calendar and timetable, and watch academic pace.",
    responsibilities: ["Maintain subject-wise lecture plans (Theory and Practical).", "Configure semester calendars, slots and holidays.", "Generate, review and publish timetables.", "Reschedule, cancel and add extra classes.", "Monitor lecture progress and pace alerts."],
    restrictions: ["Your scope is your department.", "Published timetables are never overwritten; changes are made session by session and are audited."],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open Academic Operations from the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access."] },
      { title: "Plan and schedule a semester", moduleKey: "academic-operations", steps: ["Configure the semester calendar and weekly slot grid.", "Create a lecture plan for each subject and division.", "Generate a timetable, review the preview and publish it."] },
    ],
    faqs: [{ q: "Does generating a timetable overwrite the published one?", a: "No. It only places planned lectures that are not yet scheduled; the result stays a draft until you publish it." }],
    troubleshooting: [CANT_SEE],
  },

  HOD_DEAN: {
    overview:
      "Heads of department and deans oversee student information, reports and conduct for their department.",
    responsibilities: ["Review department-level student records and reports.", "Approve or verify records that need senior sign-off.", "Review conduct matters for the department."],
    restrictions: [
      "Your data scope is your department, not the whole institution.",
      "Conduct records are accessible only to administrators and HoD / Dean, and access is audit-logged.",
    ],
    workflows: [
      { title: "Open your dashboard and modules", steps: ["Sign in; you land on your role's dashboard.", "Open the modules listed there or in the sidebar."] },
      { title: "Check what you can access", steps: ["Open Help & documentation and choose My access.", "Scope shows that your reach is department-level."] },
      { title: "Review department reports", moduleKey: "reports", planned: "You will view and export permission-aware reports." },
      { title: "Review conduct and recognition", moduleKey: "recognition-conduct", planned: "You will review, approve and record conduct matters for your department." },
    ],
    faqs: [{ q: "Can I see other departments?", a: "No. Scope keeps you within your department." }],
    troubleshooting: [CANT_SEE],
  },
};
