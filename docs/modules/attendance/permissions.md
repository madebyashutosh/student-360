# Permissions

Two checks must both pass (`scope.ts`): the **module permission** (Modules and permissions admin screen, stored in `RolePermission`) and the **scope grant** from `src/lib/permissions/grants.ts`. Frontend checks are only for navigation.

## Scope grants

| Role | `attendance:read` | `attendance:write` |
|---|---|---|
| Administrator | all | all |
| Faculty | department | department |
| HoD | department | – |
| Examination staff | department | – |
| Mentor | assigned students | – |
| Student | self | – |

## Module actions → operations

VIEW: dashboards, eligibility, reports, history. CREATE: sessions, drafts, submit, import, template. EDIT: corrections. EXPORT: CSV downloads. MANAGE: thresholds. Faculty assignments are no longer managed here: they need Manage on Subject Management plus a `schedule:write` grant for the department (see `docs/modules/subjects.md`); attendance only reads the assignments to authorize faculty.

## Default module presets (new installs)

| Role | Actions |
|---|---|
| Administrator | all |
| Faculty | VIEW, CREATE, EDIT |
| HoD | VIEW, EXPORT |
| Examination staff, Mentor, Student | VIEW |

## Matrix (defaults)

| Operation | Admin | Faculty | HoD | Exam staff | Mentor | Student |
|---|---|---|---|---|---|---|
| View | all | own department | own department | own department | assigned students | own only |
| Create / submit | all | assigned subject + section | – | – | – | – |
| Update (correct) | all | assigned subject + section | – | – | – | – |
| Import | all | assigned subjects | – | – | – | – |
| Export | all | – | own department | – | – | – |
| Configure thresholds / assignments | yes (institution level: unrestricted writers only) | – | – | – | – | – |
| View reports | all | own department | own department | own department | – | – |
| View audit history | via Audit logs (administrator) | – | – | – | – | – |

An administrator can change presets per role under Modules and permissions; the grants above are not editable there.

## Ownership and scope rules

- Students: `getStudentAttendance` allows only the student's own id (grant `self`).
- Department scope: lists are filtered to `actor.departmentIds`; single resources checked with `can()`.
- Faculty: writes need a `FacultySubjectAssignment` for the subject, section and academic year; unrestricted writers (Administrator) skip it.
- Department-level thresholds need write access to that department; institution thresholds need unrestricted write.

## Auditing

All writes and exports are audit-logged (see [database-schema.md](database-schema.md)). Attendance read access is not audit-logged (the module is not marked sensitive).

Existing databases: presets apply only when a module is first registered, so HoD Export and Examination-staff View are not added to an existing install automatically; set them under Modules and permissions or use "Reset to preset".
