# Module: Students (`src/modules/students`, plus `institution`)

**Purpose:** central student identity and profile aggregation. **Owns:** Student, Guardian, Enrollment history; (`institution` owns Institution/School/Department/Batch/Division/AcademicYear/Semester/Subject).
**Key rules:** UUID `id` + unique institutional student ID; enrollment changes append history rows; `Student.userId` links to the Better Auth user.
**Permissions:** `student:read` (self / assigned / department / all), `student:write` (Administrator).
**API:** `/api/v1/students`, `/api/v1/students/{id}`, `/api/v1/students/{id}/profile` (aggregates other modules via their `index.ts`).
**Depends on:** institution, audit. **Depended on by:** every other domain.
**Status:** not implemented.

## Bulk import (Excel)

Students → **Bulk add** and User Management → Users → **Bulk add** import `.xlsx` files (max 1000 rows / 4 MB) via `src/lib/import` (exceljs; only `workbook.ts` imports it). Flow: download template (`GET …/import/template`: Data sheet with frozen header, examples, dropdowns, Instructions sheet) → upload → preview (`POST …/import`, `mode=preview`) → confirm → commit in batches of 20 rows (`mode=commit`, `rows=[…]`) → summary + downloadable CSV error report.

- Endpoints: `/api/v1/students/import`, `/api/v1/admin/users/import` (users cannot be given the Student role; use the Students import).
- The server re-parses and re-validates the whole file on every request and creates rows through `createStudent` / `createUser`, so schemas, `authorize()`, department scope, audit and invitations are never bypassed.
- Each row is its own transaction: valid rows are created, invalid rows are never skipped silently (reported with reasons). Existing records (email, student/user ID, admission number) are rejected, never updated; duplicates inside the file are flagged.
