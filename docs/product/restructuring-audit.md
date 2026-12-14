# Audit: information architecture, academic domain and administration (Stage 1)

Snapshot of the application **before** the restructuring. Taken from the code, the Prisma models and the dev database. The result of the restructuring is described in [information-architecture.md](../architecture/information-architecture.md) and the module docs; the decisions are in [ADR-0002](../decisions/ADR-0002-universal-subjects-and-ia.md).

## 1. Navigation hierarchy (before)

The sidebar is generated from the module registry (`src/modules/access/registry.ts`): one entry per module, grouped by `ModuleCategory`. Each module owns a route prefix; secondary pages are in-page tab strips (`OpsNav`, `AcademicsNav`, `AttendanceNav`; three copies of the same component).

| Group | Entry | Module key | Route |
| --- | --- | --- | --- |
| Workspace | Dashboard / Overview | `dashboard` | role dashboard |
| Student Operations | Student Management | `students` | `/students` |
| Academic Operations | Academic Records | `academics` | `/academics` |
| | Attendance | `attendance` | `/attendance` |
| | Academic Ops | `academic-operations` | `/academic-operations` |
| Student Development | Mentoring, Events, Placements, Recognition, Reports | not implemented, hidden | |
| Administration | Users | `user-management` | `/admin/users` |
| | Structure | `institution-structure` | `/admin/structure` |
| | Modules & Permissions | `module-management` | `/admin/modules` |
| | Roles (extra route of `module-management`) | | `/admin/roles` |
| Governance | Audit Logs | `audit-logs` | `/admin/audit-logs` |
| Reference | Help & documentation, Design system | | `/help`, `/design-system` |

## 2. Functionality under every section

- **Academic Records** (`/academics`): dashboard with trends; `marks` (upload wizard, import history); `examinations` (create, review, publish, withdraw); `structure` ("Subjects & grading": subject CRUD, per-student subject allocation, grading schemes); `students/[id]` (a student's academic record). Student profile has an Academics tab.
- **Attendance** (`/attendance`): dashboard; `mark` (sessions, marking, corrections); `students/[id]`; `eligibility`; `import`; `reports`; `settings` (thresholds, faculty-subject assignments).
- **Academic Ops** (`/academic-operations`): overview (pace, alerts); `plans` and `plans/[id]` (lecture plans per subject + section + year, planned sessions); `calendar` (semester calendars, slots, weekly pattern, holidays, rooms); `timetable` (generation preview, publish, views); `schedule` (reschedule, cancel, shift, reassign); `extra-classes`; `my-lectures`; `progress`; `alerts`; `changes`.
- **Users** (`/admin/users`, `/admin/users/[id]`): table with bulk actions, import/export, create/edit sheet, detail page with tabs (profile, access, sessions, activity).
- **Structure** (`/admin/structure`): one tab per Schools, Departments, Programs, Sections, Semesters (updated by ADR-0004; earlier: Batches, Divisions; removed by ADR-0005); create/edit/activate/delete with safeguards.
- **Modules & Permissions** (`/admin/modules`): permission matrix (role × module × action) and module registry (enable/disable).
- **Roles** (`/admin/roles`): read-only role list with user and module counts.
- **Audit Logs**, **Help Center** (guides per module, `HelpHint` in headers).

## 3. Database entities and relationships (before)

```
School 1─* Department 1─* Program 1─* Section   (Section stored directly under Program with admissionYear; legacy Batch/Division removed, see ADR-0004/0005)
                    │  └─* Semester (per department, by number)
                    ├─* Subject (code unique per department; semester, credits on the subject)
                    ├─* Examination, SemesterCalendar, AcademicRoom, AttendanceThreshold
User 1─1 UserProfile(department, status) 1─* UserRole(enum Role)
Role (enum, 9 fixed) ─* RolePermission(role, moduleKey, action) *─1 AppModule
StudentProfile ─* StudentAcademicMapping (history), SubjectAllocation, SubjectResult, AttendanceRecord
Subject ─* SubjectAllocation, SubjectResult, AttendanceSession, AttendanceThreshold,
          FacultySubjectAssignment, SubjectLecturePlan, LectureSession
SubjectLecturePlan(subject, section, academicYear, semester, facultyId)
   ─* PlannedLectureSession ─* TimetableEntry / LectureSession ─* LectureChange
AuditLog(actor, action, targetType, targetId, changes)
```

Observations: there is **no Program, no AcademicYear entity** (academic year is a string on calendars, plans, examinations, allocations); roles are a **Prisma enum**, not rows; "permission" is the pair (module, action).

## 4. Subject and lecture plan models (before)

- `Subject` is **department-scoped**: `@@unique([departmentId, code])`, `departmentId` required, `semester` and `credits` stored on the subject. The same course taught in two departments, or in another semester, would be a second row.
- Everything that refers to a subject uses the subject id (results, allocations, attendance, faculty assignments, plans, lectures), so subject rows can not be merged without rewriting history.
- `SubjectLecturePlan` is one **operational** plan per (subject, section, academicYear) with its faculty, rooms and ordered `PlannedLectureSession`s; the timetable engine, progress and alerts all read it. It has no versioning, status or ownership of reusable content.
- Dev database: 1 subject, 0 plans, no duplicate codes. Production data is unknown, so the migration must not assume that.

## 5. References implementation (before)

`HelpReferences` (`src/components/academic-operations/help-references.tsx`) is a server component rendering a bordered `rounded-lg border bg-card` section with an icon heading "References" and a two-column list of links to Help Center guides. It filters links through `getHelpContext(actor)` (the Help Center's own visibility rules) and renders nothing when none qualify. It is used at the bottom of Academic Ops, Academic Records, Student, Admin pages. It links **documentation only**; there is no component that shows related records.

Reusable pattern: bordered section + heading + two-column link grid + permission-filtered input. Gap: relationship data (counts, labels, links to detail pages, empty and unavailable states).

## 6. UX inconsistencies and redundancy

1. Sidebar label "Academic Ops" differs from the module name; "Users" vs "User Management"; "Structure" vs "Institutional Structure".
2. Subjects are configured under Academic Records ("Subjects & grading") but consumed by Academic Ops, Attendance and Examinations; there is no home for subjects.
3. Lecture plans, calendar and timetable are 10 flat tabs under one module with mixed concerns (planning, scheduling, progress, history).
4. "Modules & Permissions" and "Roles" are two sidebar entries for one concept; Roles links back to the matrix.
5. Three identical tab-strip components; headings and breadcrumbs differ (`Administration` crumbs have no link, tab names differ per module).
6. Structure has no view of what depends on an entity (students, subjects) beyond delete/deactivate errors.
7. References exists only as help links.

## 7. Breaking changes and migration risks

| Risk | Handling |
| --- | --- |
| Subject uniqueness is per department; universal codes could collide in existing data | Keep `(departmentId, code)` for existing rows; enforce case-insensitive **global** uniqueness for new subjects in the service; list legacy duplicates for review. No automatic merge (same code or name may mean different things). |
| `Subject.departmentId`/`semester` are read by results, attendance, examinations, allocation | Columns stay (`departmentId` becomes the optional "home department"); offerings are additive and backfilled from them. |
| Lecture plans drive the timetable engine | Operational plan unchanged; versions are reusable content and `SubjectLecturePlan.versionId` is nullable. Existing plans stay "unversioned". |
| Published uniqueness (one published version per subject) cannot be expressed in Prisma | Partial unique index in the migration plus a transactional check in the service. |
| Route renames (`/admin/modules`, `/admin/roles`) are bookmarked and linked from help content | Old routes redirect to the new Access Control page; `moduleKeyForPath` keeps resolving them. |
| Module registry rows are keyed by `key` | Keys are unchanged; a new `subject-management` module is added with presets (sync inserts it without touching existing grants). |
| Role enum is fixed | Access Control manages grants and assignments; creating new role names is out of scope and documented. |
| Existing help content and tests mention old labels | Updated in the same change; `help-catalog` test checks link targets. |
