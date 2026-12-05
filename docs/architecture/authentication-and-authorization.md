# Authentication and Authorization

## Authentication — Better Auth

- Config: `src/lib/auth/auth.ts` (Prisma adapter, email+password, `disableSignUp: true` — accounts are provisioned by admins; secure cookies in production; `nextCookies()` plugin last).
- HTTP handler: `src/app/api/auth/[...all]/route.ts`.
- Browser: `src/lib/auth/client.ts` (`signIn`, `signOut`, `useSession`).
- Server: `getSession()` validates the cookie session; `requireActor()` returns an `Actor` or throws `UNAUTHENTICATED`.
- `src/app/(dashboard)/layout.tsx` redirects anonymous users to `/sign-in`.
- Better Auth owns users/sessions/accounts; do not duplicate them. Sign-up is disabled until an admin user-provisioning flow is built (the seed uses Better Auth's API with sign-up enabled in a script-local instance).

## Roles — relation to Better Auth

Institutional roles are stored in `UserRole (userId → user.id, role)`, one row per role. This keeps authentication data untouched. Roles: ADMINISTRATOR, STUDENT, FACULTY, MENTOR, EXAMINATION_STAFF, EVENTS_COORDINATOR, PLACEMENT_STAFF, HOD_DEAN.

## Authorization — `src/lib/permissions`

- `Actor`: `{ userId, roles, studentId?, departmentIds?, batchIds?, assignedStudentIds? }`. Scope ids are filled in by modules as their tables exist.
- `Resource`: `{ studentId?, departmentId?, batchId? }`.
- `grants.ts`: `Role → [{ permission, scope }]`; scopes: `all | department | batch | assigned | self`.
- `can(actor, permission, resource)` is pure and deny-by-default; `authorize()` throws `FORBIDDEN`.

Examples enforced: students read only themselves (`self`); mentors only assigned students; conduct/audit only Administrator and HoD/Dean (department-scoped). Scoped grants with missing resource data deny.

## Rules

Authenticate first, then authorize in the service for every protected operation. Frontend role checks are UX only. Log sensitive access via the audit module.

## Required configuration

`BETTER_AUTH_SECRET` (≥32 chars), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`; tables created via `npm run db:migrate`.
