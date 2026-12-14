# Operations

## Local setup

`npm install`, `npm run infra:up`, `npm run db:migrate` (or `db:deploy`), `npm run dev`. Environment variables are the project's existing ones (`DATABASE_URL`, `DIRECT_URL`, `STORAGE_*`, Better Auth); attendance adds none. The module needs no seed data and no dummy students.

## Enabling for existing databases

1. Apply the migration `20261209091152_attendance_module` (`npm run db:deploy`).
2. Module presets apply only to newly registered modules. For an existing install, review Modules and permissions: Faculty (View, Create, Edit), HoD (View, Export), Examination staff and Mentor (View), Student (View).
3. Configure a threshold at **Attendance → Thresholds & assignments**; until then everyone shows "Not yet evaluated".
4. Assign faculty to subjects and sections; faculty cannot mark attendance without an assignment.
5. Allocate subjects to students under Academic Records; rosters are built from allocations.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Faculty sees no subjects | No assignment for that academic year, or nothing allocated for the semester |
| Roster is empty | Students are inactive, in another section, or lack a subject allocation |
| Everyone "Not yet evaluated" | No threshold configured, or no submitted session yet |
| Import: "Nothing can be imported" | Every row invalid or duplicate; use the preview and error report |
| Route type errors in dev | Run `npx next typegen` |
| 403 for HoD export | Export action missing in Modules and permissions |

## Logging and audit inspection

Open Audit logs (administrator) and filter by target type Attendance. Entries record the actor, action, summary and relevant ids; imports include the file hash. See OWASP Logging guidance in the README references. Corrections are also queryable in `attendance_correction`.

## Deployment

Run `db:deploy` before starting the new build. The migration is additive and does not lock existing tables. Large populations: views cap at 3,000 rows; filter by program, admission year or section.

## Rollback

Code rollback is safe while the tables remain (unused). To remove the module's data, restore from a backup or drop the five `attendance_*` / `faculty_subject_assignment` tables manually through a reviewed new migration; do not edit the applied migration. Never run destructive changes against production without a backup.
