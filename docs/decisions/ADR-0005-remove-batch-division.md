# ADR-0005: Remove Batch, Division and Cohort; Section directly under Program

**Status:** accepted. Supersedes the storage decisions of ADR-0004.

## Context
ADR-0004 kept the legacy `Batch` table as an internal admission cohort and the `Division` table as Section. Two tables and two id columns (`batchId`, `divisionId`) remained on every academic record, and the vocabulary leaked into code, filters and the API.

## Decision
- Hierarchy: **School → Department → Program → Section**.
- `Section(programId, name, admissionYear, expectedGraduationYear?, status ACTIVE|COMPLETED, isActive)`, unique `(programId, admissionYear, name)`, FK to Program `Restrict`. Department is derived via `section.program.departmentId`.
- **Admission year is an attribute** of Section and student, not an entity. Batch, Division and Cohort no longer exist anywhere.
- Students and mappings carry `sectionId?` only; program comes from the section. Student `admissionYear` must equal the section's (application-level validation in `resolveAssignment`).
- Attendance sessions, faculty assignments, lecture plans and lecture sessions use `sectionId`. Attendance thresholds: level `BATCH` → `PROGRAM` with `programId?`/`admissionYear?`. Subject offerings: `programId?`, `admissionYear?`, `sectionId?`, `scopeKey` = `departmentId|programId|semester|admissionYear|sectionId|academicYear` (`-` for null). Examinations: required `programId` and `admissionYear`.
- Authorization: the `batch` scope, `Actor.batchIds` and `Resource.batchId` are removed; scopes are `all | department | assigned | self`.
- API/query vocabulary: `sectionId`; filters `dept, program, year, section`; attendance reports `groupBy=section|program|semester|subject`.

## Consequences
- Simpler model and vocabulary; Section A/2025 and Section A/2026 stay distinct by the DB unique key.
- The admission-year match between student and section is not a DB constraint.
- Old audit rows still mention batches/divisions; enum value `STUDENTS_DIVISION_REASSIGNED` is kept so they stay readable.

## Migration
`20261214140000_remove_batch_division`: archives `batch`, `division`, `fk_map` and `needs_review` in schema `legacy_structure`; creates sections with the **old division ids** (IDs preserved); a duplicate `(program, year, label)` gets a `-N` suffix and is listed in `needs_review`; batch-only students get a `General` section; batches without a program and free-text exam cohorts map to a `GENERAL` program (listed in `needs_review` for admin correction). Guards raise an exception if anything is unmapped. Old columns, the `batch`/`division` tables and the `BatchStatus` enum are dropped. Covered by `tests/integration/migration-sections.test.ts`.

## Rollback
Run `prisma/rollbacks/20261214140000_remove_batch_division.sql` manually with `psql` (it restores `batch`/`division` from `legacy_structure`; new sections get a Division and a Batch per program/year; program-wide thresholds are expanded into one `BATCH` row per batch), then delete the `_prisma_migrations` row for the migration. Keep `legacy_structure` until verified. Back up first.

## Remaining risks
- `needs_review` rows (suffixed labels, `GENERAL` programs, `General` sections) need administrator correction.
- Data created after the migration cannot be restored perfectly by the rollback (best-effort Batch/Division synthesis).
- `legacy_structure` is outside the Prisma schema and must be dropped manually once no longer needed.
