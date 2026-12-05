# Module: Students (`src/modules/students`, plus `institution`)

**Purpose:** central student identity and profile aggregation. **Owns:** Student, Guardian, Enrollment history; (`institution` owns Institution/School/Department/Batch/Division/AcademicYear/Semester/Subject).
**Key rules:** UUID `id` + unique institutional student ID; enrollment changes append history rows; `Student.userId` links to the Better Auth user.
**Permissions:** `student:read` (self / assigned / department / all), `student:write` (Administrator).
**API:** `/api/v1/students`, `/api/v1/students/{id}`, `/api/v1/students/{id}/profile` (aggregates other modules via their `index.ts`).
**Depends on:** institution, audit. **Depended on by:** every other domain.
**Status:** not implemented.
