# Authentication and Authorization

## Authentication — Better Auth

- Config: `src/lib/auth/auth.ts` (Prisma adapter, email+password, `disableSignUp: true` — accounts are provisioned by admins; secure cookies in production; `nextCookies()` plugin last).
- HTTP handler: `src/app/api/auth/[...all]/route.ts`.
- Browser: `src/lib/auth/client.ts` (`signIn`, `signOut`, `useSession`).
- Server: `getSession()` validates the cookie session; `requireActor()` returns an `Actor` or throws `UNAUTHENTICATED`.
- `src/app/(dashboard)/layout.tsx` redirects anonymous users to `/sign-in`.
- Better Auth owns users/sessions/accounts; do not duplicate them. Sign-up is disabled until an admin user-provisioning flow is built (the seed uses Better Auth's API with sign-up enabled in a script-local instance).

## Roles — relation to Better Auth

Institutional roles are stored in `UserRole (userId → user.id, role)`, one row per role. This keeps authentication data untouched. Roles: ADMINISTRATOR, STUDENT, FACULTY, MENTOR, EXAMINATION_STAFF, EVENTS_COORDINATOR, PLACEMENT_STAFF, HOD_DEAN, ACADEMIC_COORDINATOR (academic operations: `schedule:read|write|complete`). Teaching plans add no permissions: master plans use the lecture-plan rules (`schedule:write` in the department), section customisation and progress corrections need `schedule:write`, faculty record progress only for their own lectures (`schedule:complete`), and reads follow `schedule:read` scope.

## Authorization — `src/lib/permissions`

- `Actor`: `{ userId, roles, studentId?, departmentIds?, assignedStudentIds? }`. Scope ids are filled in by modules as their tables exist.
- `Resource`: `{ studentId?, departmentId? }`.
- `grants.ts`: `Role → [{ permission, scope }]`; scopes: `all | department | assigned | self` (the former `batch` scope, `Actor.batchIds` and `Resource.batchId` were removed with ADR-0005).
- `can(actor, permission, resource)` is pure and deny-by-default; `authorize()` throws `FORBIDDEN`.

Examples enforced: students read only themselves (`self`); mentors only assigned students; conduct/audit only Administrator and HoD (department-scoped). Scoped grants with missing resource data deny.

## Rules

Authenticate first, then authorize in the service for every protected operation. Frontend role checks are UX only. Log sensitive access via the audit module.

## Required configuration

`BETTER_AUTH_SECRET` (≥32 chars), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`; tables created via `npm run db:migrate`.

## Access management (login, users, modules)

- **Login:** `/login` (shared). Post-login, `/auth/continue` resolves the destination server-side: a sanitized `callbackUrl` (same-origin path only) if the actor may access it, else the role home from `ROLE_META` (`src/modules/access/shared.ts`). `src/proxy.ts` is only an optimistic cookie gate; pages call guards (`requirePageActor`, `requireModulePage`) and APIs call `authorizeModule`.
- **Account state:** `UserProfile.status` (ACTIVE, INVITED, PENDING_ACTIVATION, SUSPENDED, DEACTIVATED). Better Auth session creation fails closed unless ACTIVE; `resolveActor()` re-reads status and roles on every request, and deactivation deletes sessions.
- **Invitations / password reset:** single-use expiring tokens stored as Better Auth verification rows (`/reset-password?token=`). The forgot-password response never reveals whether an email exists. In development the link is printed to the server console; no mail transport is configured.
- **Module permissions:** `AppModule` registry + `RolePermission` (role, module, action), read per request. Administrator grants are fixed; core modules cannot be disabled; a disabled module is denied for everyone. Module access is orthogonal to scope grants in `src/lib/permissions` (department, assigned student, self), which still apply.
- **Safeguards:** no self-deactivation, last active administrator protected, only administrators manage administrator accounts.
- **Audit:** every administrative change writes `AuditLog` via `recordAudit`; secrets are stripped by `stripSecrets`.
- **Demo data:** `SEED_DEMO_USERS=true` with `SEED_DEMO_PASSWORD` in `npm run db:seed` creates one user per role.

## Access Control UI and subject permissions

`/admin/access` (module `module-management`, labelled "Access Control") manages the matrix, module registry and role assignments; `/admin/modules` and `/admin/roles` redirect there. Module `subject-management` follows the same model: catalogue/offering writes need the module action plus `academics:write` in the department; lecture plan writes need the action plus `schedule:write`. References resolvers authorize with the same checks (`docs/architecture/references-standard.md`).

## Help Center (`/help`)

`src/modules/help` adds documentation without a second permission engine or registry.

- **Live data:** `getEffectiveAccess` / `getPermissionMatrix` / `describeRoleAccess` (module + `RolePermission`, disabled modules shown as unavailable), `ROLE_META`, `MODULE_DEFINITIONS` (names, routes, `implemented`) and `ROLE_GRANTS` (record scope, mapped per module in `help/scope.ts`).
- **Written content:** `src/modules/help/content/*.ts`, keyed by role and module key. Add or edit prose there; only document features that exist and mark the rest "Not yet available" (driven by `implemented`). A unit test fails if a role or module lacks a guide.
- **Visibility:** every article has a rule (`all`, own `role` or `module-management` VIEW, or VIEW on a `module`), applied on the server to navigation, the search index and each page. `/help/roles-permissions` needs `module-management` VIEW and the service re-authorizes.
- **Access denied:** `/access-denied?from=<path>` names only the module and links to help; it never reveals which roles hold a permission.

**Teaching progress.** Teaching plans and subtopic progress reuse existing permissions: coordinators with `schedule:write` in the department edit section teaching plans and void records; only the lecture's own faculty can record taught subtopics (coordinators and other faculty get 403); `schedule:read` views the dashboard, scoped by department.
