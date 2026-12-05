# Database Architecture

PostgreSQL on Supabase; **Prisma schema is the source of truth**, changed only via Prisma Migrate. Currently implemented: Better Auth tables + `UserRole`. Everything else below is the **planned** model — add per module, not speculatively.

## Connections

| Variable | Use | Supabase endpoint |
|---|---|---|
| `DATABASE_URL` | App runtime (pooled, `pgbouncer=true`) | Supavisor transaction mode, port 6543 |
| `DIRECT_URL` | Prisma CLI migrations only | Session/direct connection, port 5432 |

`prisma.config.ts` points the CLI at `DIRECT_URL`; the runtime client (`@prisma/adapter-pg`) uses `DATABASE_URL`. Never expose either to the browser.

## Workflow

`npm run db:migrate -- --name <change>` (dev) → commit `prisma/migrations/*` → `npm run db:deploy` (deploy). Never edit applied migrations. Seed: `npm run db:seed` (idempotent dev admin). Client generated to `src/generated/prisma` (`npm run db:generate`).

## Conventions

UUID PKs for internal entities; institutional student ID is a separate unique column. FKs everywhere; indexes on FKs and filter/sort columns. Historical data is append-only (new rows for batch/division/semester changes). Related writes use transactions.

## Better Auth models (implemented)

`user`, `session`, `account`, `verification` — owned by Better Auth (table names mapped to its defaults). `UserRole(userId, role)` is ours: institutional roles referencing `user.id`. Student ↔ user linkage will be a nullable unique `Student.userId`.

## Planned model (by domain)

- **Institution:** Institution → School → Department → Batch → Division; AcademicYear, Semester, Subject.
- **Students:** Student (UUID, institutionalId, status), Guardian, Enrollment history (student, batch, division, semester, from/to).
- **Academics:** SubjectAllocation, Examination, Mark, SemesterResult (SGPA), cumulative CGPA, Backlog.
- **Attendance:** AttendanceSession, AttendanceRecord; percentage and eligibility computed.
- **Mentoring:** MentorAssignment, MentoringNote/Observation, Intervention.
- **Events:** Event, Participation, Achievement (+ certificate Document).
- **Placements:** PlacementRecord (company, role, package, status).
- **Recognition:** Badge, BadgeAward.
- **Conduct:** Incident, StudentResponse, Review, Decision (restricted).
- **Verification:** VerificationRequest + VerificationEvent history (polymorphic target).
- **Audit:** AuditLog (actor, action, entity, before/after, sensitive-access entries).
- **Documents:** Document metadata (bucket, path, owner entity, size, type, uploader).
