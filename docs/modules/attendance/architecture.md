# Architecture

## Purpose and boundaries

Owns attendance sessions, records, corrections, eligibility thresholds and faculty-subject assignments. It references students, subjects, departments, programs and sections by id and never copies them. It does not own timetables, leave or condonation.

## Request flow

`UI → Route Handler / server page → requireActor() → Zod parse → attendance service → authorizeAttendance()/authorizeSessionWrite() → Prisma → PostgreSQL`. Server-rendered pages call the same service functions. Route handlers are thin (`handle()`, `parse()`, `ok()`).

## Files (`src/modules/attendance`)

| File | Role |
|---|---|
| `shared.ts` | Client-safe constants and view types (statuses, labels, import columns and limits) |
| `calc.ts` | Pure functions: `attendancePercent`, `evaluateEligibility`, `resolveThreshold`, `addTally` |
| `schemas.ts` | Zod schemas shared by API and UI |
| `scope.ts` | Authorization: module action + scope grant + faculty assignment |
| `sessions.ts` | Options, sessions, roster, draft/submit, corrections |
| `config.ts` | Thresholds (with history) and the faculty-assignment services (`assignFaculty`, `removeAssignment`, `listManagedAssignments`, `getAssignmentOptions`, `listFaculty`), authorized through Subject Management |
| `summary.ts` | Student record, dashboard, eligibility and report aggregation |
| `import.ts` | Template, preview and commit of XLSX/CSV files |
| `export.ts` | CSV export with audit entry and formula-injection guard |
| `index.ts` | Public API; other modules import only this |

UI: `src/app/(app)/attendance/**`, `src/components/attendance/*`. Client components import `@/modules/attendance/shared` only.

## Reused components

- `@/modules/access` (`authorizeModule`, module registry, `requireModulePage`) for module permissions.
- `@/lib/permissions` (`can`, `ROLE_GRANTS`) for scope.
- `@/modules/audit` (`recordAudit`) in the same transaction as the change.
- `@/modules/academics` `parseTable` for XLSX/CSV parsing (shared with marks import), subjects and `SubjectAllocation`.
- `@/modules/institution` structure for departments, programs, sections, semesters.
- Students: `StudentProfile.sectionId`/`academicStatus` define the roster.

## Design decisions

- **Derived, not stored.** Percentages and eligibility are computed from submitted sessions on every read, so a correction or threshold change is reflected immediately and nothing can be edited by hand.
- **OPEN vs SUBMITTED.** Drafts do not count as conducted. After submit, changes go through append-only corrections.
- **Roster = active students in the section allocated the subject.** Prevents rosters from needing a second source of truth.
- **Threshold rows with `effectiveFrom/To`.** Changes close and reopen rows, keeping history without snapshotting every decision.
- **Faculty assignments** (`FacultySubjectAssignment`) are managed from Subject Management → Faculty Assignments, authorized by `subject-management` Manage plus `schedule:write` in the department. The service code and API (`/api/v1/attendance/assignments`) stay in this module because attendance and Academic Operations both read the same rows; attendance authorizes marking by them, and administrators with an "all" write grant bypass the check.
- **Actor ids without FKs** so history survives user removal.
- **Roster caps.** Dashboard, eligibility and report views read at most 3,000 student-subject rows and flag `truncated`.

Data flow diagram: [diagrams/attendance-flow.mmd](diagrams/attendance-flow.mmd).
