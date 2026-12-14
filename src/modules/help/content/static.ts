import type { Block, FaqItem, GlossaryItem } from "../types";

export const FAQS: FaqItem[] = [
  {
    q: "How do I log in?",
    a: "Open the sign-in page, enter your institutional email and password, and select Sign in. You land on your role's dashboard, or on the page you were trying to open if you are allowed to see it. Accounts are created by an administrator; there is no self-registration.",
  },
  {
    q: "How do I reset my password?",
    a: "Select Forgot password on the sign-in page and enter your institutional email. If the address belongs to an account, a single-use link that is valid for one hour is sent. The page shows the same message whether or not the address exists, so it never confirms who has an account.",
  },
  {
    q: "Why can't I access a particular module?",
    a: "Access depends on your role. A module opens only when it is enabled and one of your roles holds the permission. Open My access to see exactly what you hold. If a module is listed as restricted, ask an administrator whether your role should include it.",
  },
  {
    q: "Why is a module missing from my navigation?",
    a: "The sidebar lists only modules you can view that are enabled and already have pages. Modules that are disabled, not yet built, or outside your role do not appear. My access shows which of these applies.",
  },
  {
    q: "How do I know my role?",
    a: "Open My access. It shows your role or roles, your account status and what each role allows. Your role also decides which dashboard you land on after signing in.",
  },
  {
    q: "Who can change my permissions?",
    a: "Only administrators. Permissions belong to roles, not individual people, so an administrator changes what a role may do or assigns you a different role. Every such change is recorded in the audit log.",
  },
  {
    q: "What happens when my account is deactivated?",
    a: "You are signed out of every device immediately and cannot sign in again until an administrator reactivates the account. Suspended accounts behave the same way. Your records are kept.",
  },
  {
    q: "How can I request access?",
    a: "Contact your institution's Student 360 administrator and say which module and which actions you need, and why. There is no in-app request form yet. The administrator can assign a role that includes the module or adjust the role's permissions.",
  },
  {
    q: "Why was I signed out?",
    a: "Sessions last seven days and then expire. You are also signed out when an administrator revokes your sessions, or suspends or deactivates your account. Sign in again to continue; if sign-in is refused, contact an administrator.",
  },
  { q: "Why can't I pick a program, section or semester for a student?", a: "Those lists come from Institutional Structure and only show active entries that belong to the chosen department ((and program for sections)). Ask an administrator to add or reactivate the entry under Administration → Institutional Structure." },
  { q: "Why are my academic figures missing a result?", a: "Only published results count. Marks still in draft, or results withdrawn for correction, are left out of SGPA, CGPA and backlogs until they are published again." },
];

export const GLOSSARY: GlossaryItem[] = [
  {
    term: "Institutional ID",
    definition:
      "The unique identifier your institution assigns to a person, for example a student number or staff ID. It is separate from the internal record ID that the system generates.",
  },
  {
    term: "Student profile",
    definition:
      "The single unified record kept for a student from admission to graduation. Other modules refer to the student by id rather than copying their data. Browse students under Students and open a profile for the full record.",
  },
  {
    term: "Verified record",
    definition:
      "A record that an authorised person has reviewed and approved. Verification applies to records such as achievements and is planned for the Events & Achievements module.",
  },
  {
    term: "Pending verification",
    definition: "A record that has been submitted but not yet reviewed. It does not count as verified until an authorised reviewer approves it.",
  },
  {
    term: "Role",
    definition:
      "A named set of responsibilities, such as Student or Mentor, assigned to a user. Roles decide which modules and actions a person can use. A user can hold more than one role.",
  },
  {
    term: "Permission",
    definition:
      "A single action a role may perform in a module: View, Create, Edit, Delete, Export, Approve / Verify or Manage. Only actions that make sense for a module are offered.",
  },
  {
    term: "Module",
    definition:
      "A functional area of Student 360, such as Attendance or User Management. A module can be enabled or disabled, and a disabled module is unavailable to everyone.",
  },
  {
    term: "Scope",
    definition:
      "How far a permission reaches over student data: all records, your own department, your own section, only students assigned to you, or only your own records. A module permission never overrides scope.",
  },
  {
    term: "Audit log",
    definition:
      "A read-only history of administrative changes: who did what, to whom and when. It never stores passwords or reset tokens.",
  },
  {
    term: "Account status",
    definition:
      "Where an account is in its lifecycle: Active, Invited, Pending activation, Suspended or Deactivated. Only Active accounts can sign in.",
  },
  {
    term: "Institutional structure",
    definition: "The configured hierarchy of schools, departments, programs, sections and semesters that students, subjects and examinations are placed in. Managed by administrators under Administration → Institutional Structure.",
  },
  {
    term: "Program",
    definition: "A degree or academic program within a department, such as B.Tech Computer Science. Programs contain sections.",
  },
  {
    term: "Section",
    definition: "A student group within a program and admission year, such as A, B or AA. The same label can exist in other programs and admission years.",
  },
  {
    term: "Deactivated (structure)",
    definition: "An institutional entry that can no longer be picked for new assignments. Existing students, results and history keep their reference to it.",
  },
  {
    term: "Draft result",
    definition: "A mark that has been entered or imported but not yet published. Drafts are visible to staff only and do not count towards SGPA, CGPA or backlogs.",
  },
  {
    term: "Published result",
    definition: "A result released by authorised staff. Students can see it and it counts in academic calculations. It cannot be edited until an administrator withdraws it.",
  },
  {
    term: "SGPA",
    definition: "Semester Grade Point Average: credits multiplied by grade points, summed over the semester's subjects and divided by the total credits, using each subject's first attempt.",
  },
  {
    term: "CGPA",
    definition: "Cumulative Grade Point Average: the credit-weighted average over every subject's counted attempt (latest or best, as the grading scheme says), not an average of SGPAs.",
  },
  {
    term: "Backlog",
    definition: "A subject whose most recent attempt is a fail. It is shown as Active until a later attempt passes, then as Cleared.",
  },
  {
    term: "Grading scheme",
    definition: "The percentage bands, grade points and pass or fail rules that turn marks into grades, plus the CGPA policy. One scheme is the institution default.",
  },
];

export const GETTING_STARTED: Block[] = [
  {
    type: "p",
    text: "Student 360 keeps one unified profile for every student, from admission to graduation. Students and authorised staff contribute information under role-based permissions. What you can see and do depends on your role.",
  },
  { type: "h2", text: "Sign in for the first time" },
  {
    type: "steps",
    items: [
      "Open the invitation link your administrator sent you. It is valid for 72 hours.",
      "Choose a password and confirm it. You are never sent a password.",
      "Go to the sign-in page, enter your institutional email and password, and select Sign in.",
      "You arrive on your role's dashboard. If you were trying to open a specific page first, you return to it when your role allows it.",
    ],
  },
  { type: "route", route: "/login", label: "Sign-in page" },
  { type: "screenshot", title: "Sign in", caption: "The sign-in page.", alt: "The Student 360 sign-in page with email and password fields" },
  {
    type: "callout",
    variant: "info",
    title: "Invitation expired?",
    text: "Ask an administrator to resend the invitation. Links work once and expire after 72 hours.",
  },
  { type: "h2", text: "Find your way around" },
  {
    type: "list",
    items: [
      "The sidebar groups the modules you can open. Modules you cannot use do not appear.",
      "The user menu in the top corner shows who you are and lets you sign out.",
      "Help & documentation, the last sidebar group, brings you back here at any time.",
      "My access lists every module, what you may do in it, and whether it is restricted or disabled.",
    ],
  },
  { type: "h2", text: "What is available today" },
  {
    type: "p",
    text: "Sign-in, role dashboards, the student directory and profiles, user and role administration, module and permission management, audit logs, Institutional Structure, Academic Records (subjects, examinations, marks import, results, SGPA / CGPA), Attendance and Eligibility (sessions, import, thresholds, eligibility, reports), Academic Operations (lecture plans, semester calendars, timetables, schedule changes, progress and pace alerts) and this Help Center are working. Mentoring, events, placements, conduct, reports and institutional settings are registered but do not have pages yet. Their guides are marked as not yet available.",
  },
  { type: "h2", text: "Reset a forgotten password" },
  {
    type: "steps",
    items: [
      "On the sign-in page select Forgot password.",
      "Enter your institutional email and submit. The confirmation looks the same for every address.",
      "Open the link in the email within one hour.",
      "Enter a new password twice and save, then sign in.",
    ],
  },
  { type: "route", route: "/forgot-password", label: "Forgot password" },
];

export const HOW_ACCESS_WORKS: Block[] = [
  {
    type: "p",
    text: "Student 360 decides access in layers. Every layer is checked on the server for every request, so knowing a URL is never enough.",
  },
  { type: "h2", text: "1. Your account" },
  {
    type: "p",
    text: "Only Active accounts can sign in. Roles and status are read again on each request, so a deactivation or role change takes effect immediately without you signing out.",
  },
  { type: "h2", text: "2. Module permissions" },
  {
    type: "p",
    text: "Each role holds a set of actions per module (View, Create, Edit, Delete, Export, Approve / Verify, Manage). Only actions that fit a module are offered. Administrators configure these on the Access Control page (Permissions tab), and the change applies on the next request.",
  },
  { type: "h2", text: "3. Module status" },
  {
    type: "p",
    text: "A disabled module is unavailable to everybody, including direct links and API calls, even if a role still has permissions stored for it. Core modules such as Dashboard, User Management, Module & Permission Management and Audit Logs cannot be disabled.",
  },
  { type: "h2", text: "4. Scope over student data" },
  {
    type: "p",
    text: "Module access does not unlock every student record. Scope narrows it: students see only their own records, mentors only their assigned students, faculty and HoD their department, and some staff roles all records. Sensitive records such as conduct and audit are limited to administrators and HoD.",
  },
  {
    type: "callout",
    variant: "info",
    title: "See it for yourself",
    text: "My access shows the live result of all four layers for your account.",
  },
  { type: "route", route: "/help/my-access", label: "My access" },
];

export const ACCOUNT_SECURITY: Block[] = [
  { type: "h2", text: "Passwords" },
  {
    type: "list",
    items: [
      "Passwords are stored as one-way hashes. No one, including administrators, can read yours.",
      "Administrators never set or see your password. They can only send you a link so you can choose your own.",
      "Password reset and invitation links work once. Reset links expire after one hour and invitations after 72 hours.",
    ],
  },
  { type: "h2", text: "Sessions" },
  {
    type: "list",
    items: [
      "A session lasts up to seven days, after which you sign in again.",
      "Signing out ends the session on this device.",
      "An administrator can revoke all of your sessions, which signs you out everywhere.",
    ],
  },
  { type: "h2", text: "Account status" },
  {
    type: "list",
    items: [
      "Active: you can sign in.",
      "Invited and Pending activation: the account exists but the password has not been set yet.",
      "Suspended and Deactivated: you are signed out and cannot sign in until an administrator reactivates the account.",
    ],
  },
  {
    type: "callout",
    variant: "warning",
    title: "Protect your account",
    text: "Never share your password or reset link. Student 360 staff will not ask for either. Sign out on shared computers.",
  },
  { type: "h2", text: "Troubleshooting" },
  {
    type: "troubleshooting",
    items: [
      { problem: "Sign-in says the email or password is incorrect", fix: "The message “Invalid email or password, or the account is not active” is shown for a wrong password, an unknown email and an inactive account alike. Check both fields, reset your password, or contact an administrator." },
      { problem: "The reset link says it is invalid or expired", fix: "Links work once and expire after an hour. Request a new one from Forgot password." },
      { problem: "I was signed out unexpectedly", fix: "Your session expired or was revoked. Sign in again; if it is refused, your account may have been suspended or deactivated." },
    ],
  },
];
