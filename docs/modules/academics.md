# Module: Academics (`src/modules/academics`)

**Purpose:** subject allocation, examinations, marks (import), semester results, SGPA/CGPA, backlogs. **Owns:** SubjectAllocation, Examination, Mark, SemesterResult.
**Rules:** SGPA/CGPA computed in the service (unit-tested); mark corrections go through verification; marks import validated row-by-row with Zod and run in a transaction.
**Permissions:** `academics:read` (self/assigned/department/all), `academics:write` (Examination Staff, Administrator).
**API:** `/api/v1/students/{id}/results`, `/api/v1/marks/import`, `/api/v1/examinations`.
**Depends on:** students, institution, verification, audit. **Status:** not implemented.
