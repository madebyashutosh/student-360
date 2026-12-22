# Module: Role dashboards (`src/modules/dashboard`)

**Purpose:** one composed landing page per role (Administrator, Faculty, Student, Mentor, Examination Staff, Events Coordinator, Placement Staff, HoD / Dean), built from the existing scoped services. **Owns no tables and has no migration.** The Academic Coordinator keeps the module launcher.

## Architecture

`page → requireRoleDashboard(role) → getDashboard(actor, role) → roles/<role>.ts → module public APIs → Prisma`

- `roles/*.ts` return a `RoleBuild` (`shared.ts`): context line, 3-5 metrics, Action Centre items, quick actions, widgets, notices. They call each module's exported service, so that module's own `authorize()` and scope filters decide what is returned (teacher: own classes; mentor: active mentees; HoD / exam staff: own department; student: self). Each call is wrapped in `guard()`: a role without that module permission loses the widget rather than the page.
- `service.ts` adds the header, drops quick actions the user cannot open (`canAccessPath`), and merges the Action Centre: one item per `key`, overdue first, then priority, then earliest due date.
- Widgets are data (`list`, `bars`, `trend`, `table`, `timeline`, `calendar`); `src/components/dashboard/*` renders them identically for every role. Colours come only from semantic tokens and `StatusBadge`.
- Modules gained small read functions where nothing existed (`getTeacherProgressSummary`, `getProfileCompletion`, `getAcademicConcerns`, `getTeacherSubmissionStatus`, `getPlacementDashboardExtras`, `getResultCompleteness`, `listUpcomingEvents`).

## Rules that matter

- Attendance figures use **submitted** sessions only. Drafts and classes with nothing saved are shown as "not submitted" and never counted as absences.
- Class progress keeps the planned-syllabus vs extra-topics distinction and links to `/attendance/take/<lectureId>` rather than duplicating the editor.
- Student dashboards read only the student's own published results, attendance, achievements and placement; conduct data is never read.
- Aggregates run in parallel (`Promise.all`); no per-row queries.

## Header tools

- **Search / command menu** (`Cmd/Ctrl+K`): modules the user may open, plus student search through `GET /api/v1/students?q=` (server-scoped).
- **Notifications bell**: `GET /api/v1/dashboard/notifications` returns the primary role's Action Centre.
- **Switch demo user** (profile menu): see below.

## Demo walkthrough and switching

`src/lib/auth/demo-switch.ts`, `POST /api/v1/dev/switch-user`. The login page also offers an "Evaluator walkthrough" dropdown that signs in through the public `POST /api/v1/demo/login` (server-side; the password never reaches the browser; listed personas only). Both are public by design (hackathon evaluators), in every environment, and limited to the fixed fictional demo accounts. Switching is offered only when the caller is already signed in as a `@demo.student360.example` account; the target must be on a fixed persona list. It revokes the current session and signs in through Better Auth (`signInEmail`), forwarding the new session cookie; roles and scope are re-read from the database on the next request. Password: `DEMO_SEED_PASSWORD` (default `Student360@Demo1`).  Tests: `tests/unit/demo-switch.test.ts`.

## Not implemented

Institutional announcements and "recently viewed students" need storage that does not exist (a new table would be a migration); the header's context line and the Action Centre cover that need for now.

## Tests

`tests/unit/dashboard-actions.test.ts`, `tests/integration/dashboard.test.ts` (scope and leakage on the demo data), `tests/e2e/dashboards.spec.ts` (`DEMO_E2E=true`; real sign-in per role, screenshots in `test-results/dashboards`).
