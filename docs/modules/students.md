# Module: Students (`src/modules/students`, plus `institution`)

**Purpose:** central student identity and profile aggregation. **Owns:** Student, Guardian, Enrollment history; (`institution` owns Institution/School/Department/Program/Section/Semester/Subject).
**Key rules:** UUID `id` + unique institutional student ID; enrollment changes append history rows; `Student.userId` links to the Better Auth user.
**Permissions:** `student:read` (self / assigned / department / all), `student:write` (Administrator).
**API:** `/api/v1/students`, `/api/v1/students/{id}`, `/api/v1/students/{id}/profile` (aggregates other modules via their `index.ts`).
**Depends on:** institution, audit. **Depended on by:** every other domain.
**Status:** not implemented.

## Bulk import (Excel)

Students → **Bulk add** and User Management → Users → **Bulk add** import `.xlsx` files (max 1000 rows / 4 MB) via `src/lib/import` (exceljs; only `workbook.ts` imports it). Flow: download template (`GET …/import/template`: Data sheet with frozen header, examples, dropdowns, Instructions sheet) → upload → preview (`POST …/import`, `mode=preview`) → confirm → commit in chunks of 20 rows (`mode=commit`, `rows=[…]`) → summary + downloadable CSV error report.

- Endpoints: `/api/v1/students/import`, `/api/v1/admin/users/import` (users cannot be given the Student role; use the Students import).
- The server re-parses and re-validates the whole file on every request and creates rows through `createStudent` / `createUser`, so schemas, `authorize()`, department scope, audit and invitations are never bypassed.
- Each row is its own transaction: valid rows are created, invalid rows are never skipped silently (reported with reasons). Existing records (email, student/user ID, admission number) are rejected, never updated; duplicates inside the file are flagged.

## Program, Section and admission year

A student is placed in a **Section** (`sectionId`); the **program** is derived from the section (`section.program`) and the section's `admissionYear` must match the student's own `admissionYear` (application-level validation). The create/edit form picks Department → Program → Section (only sections of that program and year are offered). The directory filters are School, Department, Program, Admission year, Section and Semester (URL params `school, dept, program, year, section, semester`) and the table shows Program and Section; the profile shows "Section A · 2025". Invalid cross-program or assignments with a mismatched admission year are rejected (400) on create, edit, import and `POST /api/v1/students/reassign-section`. Admission and expected graduation years are never dropped; historical mapping rows keep the section they were recorded with. Bulk import columns: Department, Program, Section, Semester. See `docs/modules/institution.md`.
