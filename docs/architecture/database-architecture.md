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
- **Teaching plans (migrations `20261215120000_teaching_plans`, `20261216090000_teaching_subtopics`; `prisma/models/teaching-plans.prisma`):** hierarchy **Module → Topic → Subtopic**. `TeachingPlanModule/Topic/Subtopic` are owned by a `LecturePlanVersion` (deleted only with a draft); a subtopic carries `plannedLecture` (lecture number), `type`, optional `estimatedMinutes`, `reference` and `expectedSessions` (default 1). `SectionPlanTopic` / `SectionPlanSubtopic` are the section snapshot (`sourceTopicId`/`sourceSubtopicId` have no FK so master changes never reach them; `archivedAt` keeps history; `plannedSessionId` links a subtopic to its planned lecture by id, never by display number). `TeachingProgressRecord` is one row per subtopic per delivered lecture (`subtopicId`, planned `plannedSessionId`, actual `lectureId`, `isFinal`); a partial unique index allows one non-voided final record per subtopic; void fields support audited corrections; all FKs Restrict. Lecture demand has one source: the distinct planned lecture numbers per type, mirrored in `LecturePlanVersionTopic` / `PlannedLectureSession` (one row per planned lecture) which the timetable engine reads. The former `TeachingPlanSubmodule` table is retained read-only for migrated data (each old lecture unit became a subtopic).
- **Subjects (implemented):** `Subject` (universal), `SubjectOffering` (subject × department/program/admission year/section/semester/academic year, unique `scopeKey`), `SubjectPrerequisite`, `LecturePlanVersion` (+ `LecturePlanVersionTopic`; partial unique indexes allow one draft and one published per subject); `SubjectLecturePlan.versionId` optional FK. Migration `20261214070237_universal_subjects` is additive.
- **Students:** Student (UUID, institutionalId, status), Guardian, Enrollment history (student, section (program derived), semester, from/to).
- **Academics:** SubjectAllocation, Examination, Mark, SemesterResult (SGPA), cumulative CGPA, Backlog.
- **Attendance:** AttendanceSession, AttendanceRecord; percentage and eligibility computed.
- **Mentoring:** MentorAssignment, MentoringNote/Observation, Intervention.
- **Events & Achievements:** Event, EventParticipation, Achievement (+ AchievementRevision, AchievementVerificationEvent), EventDocument.
- **Placements:** PlacementRecord (one row per offer: company, designation, placement status, offer/joining year, confidential CTC, verification status), PlacementRecordEvent (append-only history), PlacementDocument.
- **Recognition:** RecognitionCategory, RecognitionBadge (administrator-managed configuration), StudentRecognition (category, optional badge, title, remarks, date, issuing department/authority, `ACTIVE`/`WITHDRAWN`), RecognitionDocument (`prisma/models/recognition.prisma`).
- **Conduct (restricted):** ConductCategory, ConductCase (the allegation; `caseNumber`, status), ConductResponseRequest (what the student is told), ConductStudentResponse (append-only, one per request), ConductNote (internal), ConductDecision (the finding; append-only history), ConductAction (formal action recorded against a confirmed finding), ConductDocument, ConductEvent (append-only case history) (`prisma/models/conduct.prisma`). Nothing here is joined into student profile queries.
- **Verification:** VerificationRequest + VerificationEvent history (polymorphic target).
- **Audit:** AuditLog (actor, action, entity, before/after, sensitive-access entries).
- **Documents:** Document metadata (bucket, path, owner entity, size, type, uploader).
