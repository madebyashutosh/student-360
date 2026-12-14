# Database Architecture

PostgreSQL (Docker locally, Supabase in production); **Prisma schema is the source of truth**, changed only via Prisma Migrate. Currently implemented: Better Auth tables + `UserRole`.

## Schema layout (Prisma 7 multi-file)

```
prisma/
  schema.prisma                    generator + datasource only (entry point)
  models/auth.prisma               Better Auth: User, Session, Account, Verification
  models/institutional-roles.prisma  Role enum, UserRole
  migrations/                      alongside schema.prisma
  seed.ts
```

`prisma.config.ts` sets `schema: "prisma"` (the directory), so the CLI loads `schema.prisma` and every `models/*.prisma`. Add one `models/<domain>.prisma` per domain when its first model is created (e.g. `student.prisma`, `academic.prisma`); relations across files need no imports. No preview feature is required. Everything else below is the **planned** model — add per module, not speculatively.

## Connections

| Variable | Use | Production (Supabase) | Local (Docker) |
|---|---|---|---|
| `DATABASE_URL` | App runtime | Pooled, `pgbouncer=true`, Supavisor transaction mode, port 6543 | `localhost:54320` |
| `DIRECT_URL` | Prisma CLI migrations only | Session/direct connection, port 5432 | same as `DATABASE_URL` |

`prisma.config.ts` points the CLI at `DIRECT_URL`; the runtime client (`@prisma/adapter-pg`) uses `DATABASE_URL`. Never expose either to the browser.

## Workflow

`npm run db:migrate -- --name <change>` (dev) → commit `prisma/migrations/*` → `npm run db:deploy` (deploy). Never edit applied migrations. Seed: `npm run db:seed` (idempotent dev admin). Client generated to `src/generated/prisma` (`npm run db:generate`).

## Conventions

UUID PKs for internal entities; institutional student ID is a separate unique column. FKs everywhere; indexes on FKs and filter/sort columns. Historical data is append-only (new rows for program/section/semester changes). Related writes use transactions.

## Better Auth models (implemented)

`user`, `session`, `account`, `verification` — owned by Better Auth (table names mapped to its defaults). `UserRole(userId, role)` is ours: institutional roles referencing `user.id`. Student ↔ user linkage will be a nullable unique `Student.userId`.

## Planned model (by domain)

- **Institution:** School → Department → Program → Section; Semester per department. `Section` belongs directly to a Program and carries `admissionYear` and `expectedGraduationYear?`; unique `(programId, admissionYear, name)`; department is derived via the program. Batch/Division/Cohort no longer exist (ADR-0004, ADR-0005); see `docs/modules/institution.md`. Academic years are derived strings, not a table.
- **Subjects (implemented):** `Subject` (universal), `SubjectOffering` (subject × department/program/admission year/section/semester/academic year, unique `scopeKey`), `SubjectPrerequisite`, `LecturePlanVersion` (+ `LecturePlanVersionTopic`; partial unique indexes allow one draft and one published per subject); `SubjectLecturePlan.versionId` optional FK. Migration `20261214070237_universal_subjects` is additive.
- **Students:** Student (UUID, institutionalId, status), Guardian, Enrollment history (student, section (program derived), semester, from/to).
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
