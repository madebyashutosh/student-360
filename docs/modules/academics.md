# Module: Academics (`src/modules/academics`)

**Purpose:** academic structure mapping, subject allocation, examinations, marks import, publication, SGPA/CGPA, backlogs, trends. **Status:** implemented.

**Owns** (`prisma/models/academics.prisma`): `GradingScheme` + `GradeBand`, `Subject`, `SubjectAllocation`, `StudentAcademicMapping` (history of school/department/program/section/admission year/semester, one open row per student), `Examination`, `SubjectResult` (one row per attempt), `MarksImport`. Schools, departments and the student/institutional ID are reused, never copied.

**Rules**
- SGPA = Σ(credits × grade points) / Σ credits over a semester's first attempts. CGPA is credit-weighted across every counted subject (never an average of SGPAs). Grading bands, the CGPA attempt policy (`LATEST`/`BEST`), whether failed subjects count, and the good-standing threshold come from the `GradingScheme` (`calc.ts`, pure and unit-tested). Nothing is hard-coded.
- SGPA, CGPA and backlogs are derived from **published** results only; they are never stored.
- Each attempt is a separate row (`attemptNumber`); failed attempts are never deleted. A backlog is active while the latest attempt failed.
- Marks import stages the file once, validates without writes, then commits in one Serializable transaction (claims the import first, so a double commit conflicts). Rows land as **drafts**. Drafts may be replaced only when "replace drafts" is chosen; published results are never overwritten.
- Corrections to published results: an administrator withdraws them to draft with a reason (audited), edits, and republishes.
- Subjects in an examination must belong to the department and to a semester ≤ the exam semester (backlog papers). Allocations are unique per student/subject/semester; importing marks auto-allocates missing subjects.
- Departments, programs, sections and semesters come from the configurable [institution structure](institution.md). Subject creation, allocation and examination creation validate department/program/admission year/section/semester against it (inactive ones cannot be newly used). Allocation targets a program + admission year (optionally one section), so Section A of 2026 never includes Section A of 2025; examinations are created for a department, program and admission year (stored as required `programId` + `admissionYear`); marks import matches students by program and admission year; student academic reports show Program, Admission year and Section; filters and dialogs use dependent dropdowns.
- Student create/update calls `syncStudentMapping`, closing the old mapping row and opening a new one when school/department/program/section/semester change (history preserved).

**Permissions:** module access via `authorizeModule` plus scope grants `academics:read | write | publish | configure`. Examination Staff: write/publish within their department; Administrator: all, including `configure` (grading schemes, withdrawals); HoD/Faculty: read only (faculty cannot publish); Student: own **published** results. Exam staff need a department on their user profile (the demo seed sets `CSE`).

**API** (`/api/v1/academics/…`): `subjects`, `subjects/{id}`, `allocations`, `allocations/{id}`, `grading-schemes`, `grading-schemes/{id}`, `examinations`, `examinations/{id}/{review|publish|withdraw}`, `results/{id}`, `students/{id}`, `dashboard`, `imports`, `imports/{id}/{validate|commit}`, `imports/template`.
**UI:** `/academics` (dashboard + filters), `/academics/marks` (upload wizard + history), `/academics/examinations`, `/academics/structure`, `/academics/students/{id}`, and the Academics tab of the student profile.
**Audit:** subject/allocation/grading changes, import commits, publication, withdrawal and draft edits.

**Limitations:** `.xls` is not supported (no parser dependency); save as `.xlsx` or CSV. Charts are plain SVG.
**Depends on:** students (students depends on academics for mapping sync, so academics never imports students), audit, access.

## Subjects moved to Subject Management

Subject identity (code, name, category, credits, offerings, lecture plans) is now owned by `src/modules/subjects` (`docs/modules/subjects.md`). The Academic Records "Grading & allocations" page keeps allocations, grading and examinations; subject create/edit there is disabled in favour of `/subjects`. The legacy `POST /api/v1/academics/subjects` still works and also creates the default offering. Marks, results, SGPA/CGPA, backlogs and allocations are unchanged. Allocation and examination flows still read `Subject.departmentId` and `semester`.
