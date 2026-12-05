# User Roles

| Role | Summary of access (see `src/lib/permissions/grants.ts`) |
|---|---|
| Administrator | Everything, incl. conduct and audit |
| Student | Own profile, academics, attendance, achievements; submit achievements |
| Faculty | Department students: read, attendance write, verify achievements |
| Mentor | Assigned students only: profile, academics, mentoring read/write |
| Examination Staff | Read students; read/write academics |
| Events Coordinator | Manage events; verify achievements; award recognition |
| Placement Staff | Read students; read/write placements |
| HoD / Dean | Department-wide read/verify; conduct and audit for the department |

Users may hold multiple roles (`UserRole`); grants are the union. Grants are the single source of truth — update the table and tests when changing access.
