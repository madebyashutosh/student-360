# User Roles

| Role | Summary of access (see `src/lib/permissions/grants.ts`) |
|---|---|
| Administrator | Everything, incl. conduct (read/review/decide, statistics), recognition configuration and audit |
| Student | Own profile, academics, attendance, achievements, recognition; submit achievements; respond to conduct matters formally shared with them |
| Faculty | Department students: read, attendance write, verify achievements; record/read department recognition; report conduct incidents (own reports only) |
| Mentor | Assigned students only: profile, academics, mentoring read/write, recognition read/write. No conduct access unless a reviewing authority assigns them a case |
| Examination Staff | Read students; read/write academics |
| Events Coordinator | Manage events; verify achievements; record and read recognition |
| Placement Staff | Read students; read/write/verify placements, package and offer documents |
| HoD | Department-wide read/verify; department recognition; conduct review and decisions (never on a report they filed) and aggregate conduct statistics for the department; audit |

Users may hold multiple roles (`UserRole`); grants are the union. Grants are the single source of truth — update the table and tests when changing access.

## Labels vs. identifiers

Role labels are display-only (`ROLE_META` in `src/modules/access/shared.ts`): `FACULTY` is shown as "Faculty" and `HOD_DEAN` as "HoD". Identifiers, database values and grants are unchanged. Bulk import still accepts the legacy labels "Teacher / Faculty" and "HoD / Dean".

## Academic Coordinator defaults

Academic Coordinators receive full access (view, create, edit, approve, manage) to the **Academic Operations** and **Subject Management** modules through `ROLE_PRESETS` in `src/modules/access/registry.ts`, plus department-scoped `schedule:read/write` in `grants.ts`. The sidebar (`getNavigation`) and backend (`requireModulePage`, `authorizeModule`) both derive from the same module permission rows. Presets seed rows only when a module is first registered, so an admin's later removals are never overridden; restore them in Access Control. Covered by `tests/integration/academic-coordinator-access.test.ts`.
