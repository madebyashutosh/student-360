# Module: User Management and Access Control

## User Management (`/admin/users`, module `user-management`)

Renamed from "Users"; all existing functionality (student directory, All Users table, create/edit, bulk actions, import/export, invitations and reset emails, user detail with sessions and activity) is unchanged. Tabs: Overview (counts, accounts by role), Students, All Users, Assignments (roles, department, batch/division per user, filter by role), References, History (account audit entries, `listUserHistory`). The invitation workflow was already supported and is not extended. User detail ends with a References section (roles, institutional assignments, related students).

## Access Control (`/admin/access`, module key `module-management`)

Unifies Modules & Permissions and Roles. Tabs: Overview, Roles, Permissions (the matrix), Modules (the registry), Role Assignments (`listRoleAssignments`), References, History (`listAccessHistory`). Query parameters used by reference links: `?tab=roles&role=`, `?tab=permissions&module=&action=`, `?tab=modules&module=`, `?tab=assignments&role=`.

Concepts: **Role** (fixed enum `Role`), **Permission** (module + action, `RolePermission`), **Module** (`AppModule`), **Role assignment** (`UserRole`, changed from the user's profile). No permission is hard-coded to a role name in the UI; enforcement is unchanged: `authorizeModule` plus scope grants in `src/lib/permissions`, on the server. Roles are not creatable: the decision and its reasons are in `docs/decisions/ADR-0003-custom-roles-and-academic-years.md`. Scope restrictions remain the department/assigned/self grants of `ROLE_GRANTS`.

API unchanged: `/api/v1/admin/permissions`, `/permissions/reset`, `/modules/{key}`, `/users/*`.
