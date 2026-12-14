# ADR-0004: Sections under Programs; Batch becomes an internal admission cohort

**Status:** accepted; the storage decisions below (legacy `batch`/`division` tables kept as cohort/section) are **superseded by [ADR-0005](ADR-0005-remove-batch-division.md)**, which removed Batch, Division and Cohort. The user-facing hierarchy School → Department → Program → Section stands. Supersedes the "Programs are optional" point of ADR-0002. The text below is historical.

## Context
The structure was School → Department → Program (optional) → Batch → Division. Users had to understand two extra levels and Program was often empty. We want **School → Department → Program → Section**, without losing the admission-cohort information that separates Section A of 2025 from Section A of 2026.

## Decision
- **Program** is required and owns **Sections**. A section label (A, B, AA) is unique only within a program and admission year; it is never globally unique.
- **Admission cohort** (program + admission year + expected graduation year) stays in the database as metadata and is no longer a UI level. Cohorts are created automatically with the first section of a program/year (`ensureCohort`).
- Storage names are kept: `Division` table = Section, `Batch` table = admission cohort (`programId` now required). This keeps every foreign key (students, mappings, subject offerings, allocations, faculty assignments, lecture plans, attendance sessions, examinations, thresholds) and all historical rows valid; no destructive schema change.
- A student belongs to a section; the program is derived through the cohort, and the cohort admission year must equal the student's admission year (validated on create, edit, import, reassign).
- Academic workflows keep keying on `divisionId` + `batchId`, so they are cohort-isolated by construction. Allocation and examinations are addressed by program + admission year (+ section).
- Visible vocabulary: "Section A", "Program", "admission year / intake". Where a label alone is ambiguous: "Section A · CSE 2025".

## Migration
`20261214110405_sections_under_programs`: batches without a program get a per-department `GENERAL` program ("General Programme"); `batch.programId` becomes NOT NULL; index `(programId, admissionYear)`. Each existing batch + division pair is exactly one section. Applied to the local database only; rollback = make `programId` nullable again (no column was removed).

## Consequences
- Pre-program cohorts sit under "General Programme" until an administrator re-points or renames it.
- No database unique on (program, admission year): the service enforces label uniqueness across all cohort rows of that pair.
- Students without a section have no derived program.
- Examinations remain cohort-level (department + program + admission year).
- Table and column names `batch`/`division` remain as legacy storage names; documentation and UI use Section/cohort terms.
