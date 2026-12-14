# ADR-0003: Custom roles and first-class academic years

Status: accepted. Extends ADR-0002.

## 1. Custom roles — not introduced

**Current model.** `Role` is a Prisma enum assigned through `UserRole(userId, role)`. Two layers decide access: (a) module actions (VIEW/CREATE/EDIT/…) stored as `RolePermission(role, moduleKey, action)` rows, editable in Access Control; (b) record-scope grants in `ROLE_GRANTS` (`src/lib/permissions/grants.ts`: `permission` + scope `all | department | assigned | self`) evaluated by `can()`/`authorize()` in services. Both layers are enforced server-side.

**Limitations of fixed roles.** An institution cannot add, for example, a "Lab Coordinator" without a code change and deployment; the module matrix is editable but scope grants are not.

**Why custom roles are not safe to add now.**
- Scope grants live in code and are keyed by enum value. A custom role would need a persisted grant model (permission × scope), a rewrite of `can()` and every `ROLE_GRANTS[role]` read (attendance, academics, students, subjects, references), and a UI to edit them. A custom role with module access but no scope grants would either see nothing or — if defaulted loosely — see everything, which weakens deny-by-default.
- `Role` is used in Prisma enums, `Actor.roles` typing, audit entries, help content and tests; widening it to arbitrary strings touches all of them.
- A user's existing assignments and authorization semantics would have to be migrated without changing behaviour.

**Decision.** Keep fixed roles and leave authorization untouched. Administrators already tailor access per role through the module matrix. Recommended follow-up: a `RoleDefinition` table with persisted scope grants, `UserRole` pointing at it, built-in roles seeded from `ROLE_GRANTS`, and `can()` reading the persisted grants (cached), delivered with its own authorization test suite.

## 2. Academic years — remain derived strings

**Current model.** An academic year is a `YYYY-YY` string on `SubjectOffering.academicYear` (nullable = every year), `AttendanceSession.academicYear`, `SubjectAllocation`, `Examination`, `FacultySubjectAssignment` and `SemesterCalendar`. The selectable list is derived from those rows plus the current and next year (`knownAcademicYears`).

**Assessment.** A first-class `AcademicYear` entity would add start/end dates, an "active" flag and cross-module referential integrity, but would require changing six tables to foreign keys, backfilling from free-text values (which may be inconsistently formatted), and updating imports and every filter that accepts the string. The current features need only a label; semester dates are already modelled by `SemesterCalendar`, and the string is validated by the shared `academicYear` Zod schema. There is no present requirement (overlapping years, per-year configuration) that the string cannot meet.

**Decision.** Not implemented. Revisit if per-year configuration (e.g. year-specific thresholds or promotion rules) or date-driven behaviour is needed. Migration sketch: create `academic_year`, backfill distinct strings, add nullable FKs alongside the strings, switch readers, then drop the strings in a later migration.

## 3. Attendance on offerings — implemented

Attendance sessions, imports, faculty assignments and subject allocation resolve their academic context from an active Subject Offering (see `docs/modules/subjects.md`). No schema change was needed: sessions already store section, semester and year (at the time: batch and division, replaced by `sectionId` in ADR-0005), so history is preserved. Remaining limitation: attendance thresholds at SUBJECT level are still keyed by subject only (one threshold applies wherever the subject is offered); use department or program thresholds to differ by context.
