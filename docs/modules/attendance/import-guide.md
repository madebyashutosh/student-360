# Import guide

Implementation: `src/modules/attendance/import.ts`; parser shared with marks import (`parseTable` in `@/modules/academics`). UI: `/attendance/import`; template: `GET /api/v1/attendance/imports/template?format=xlsx|csv`.

## Format

`.xlsx` or `.csv`, at most 5 MB and 5,000 rows (`ATTENDANCE_IMPORT_LIMITS`). Row 1 is the header. Academic year, semester, batch and division are chosen on screen, not in the file.

| Column | Required | Accepted values |
|---|---|---|
| Student ID | yes | Institutional student ID or admission number of an active student in the division |
| Subject Code | yes | Code of an active subject of the batch's department and the semester |
| Date | yes | `YYYY-MM-DD`, a real date, not more than 24 h ahead |
| Status | yes | Present, Late, Absent, Excused (any case) |
| Session No | no | Whole number 1–12, default 1 |

Header aliases (case-insensitive) are listed in `IMPORT_COLUMNS` in `shared.ts`, e.g. "Admission Number", "Course Code", "Session Date".

## Validation per row

Header mapping; student found in the division roster; subject found and allocated to the student; date and status format; slot range; `authorizeSessionWrite` for the subject (faculty need an assignment). Then per session: no in-file duplicates, no existing session for subject + division + date + slot (reported as duplicate), every rostered student present exactly once, and no invalid row in the same session. Otherwise the whole session is rejected.

## Flow

1. **Preview** (`POST /imports/preview`) saves nothing; returns counts and per-row problems.
2. Client can download an error report CSV (generated locally, with a formula-injection guard).
3. **Commit** (`POST /imports/commit`) re-parses the file, imports valid sessions in one transaction (60 s timeout), creates SUBMITTED sessions and records, and writes an `ATTENDANCE_IMPORTED` audit entry (file name, SHA-256 hash, counts). With nothing importable it returns 400.

Importing the same file twice: the second preview reports every row as a duplicate and the commit is rejected; nothing is changed.

## Examples

```csv
Student ID,Subject Code,Date,Status,Session No
STU-0001,CS301,2026-08-17,Present,1
STU-0002,CS301,2026-08-17,Absent,1
```

Invalid: `17/08/2026` (date format), `P` (status), a student not in the division, a session where one rostered student is missing.

## Security notes

Uploads are parsed in memory, never stored; type and size are validated before parsing; no client file name is used for paths (OWASP File Upload guidance).
