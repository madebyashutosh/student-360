# API reference

> **Terminology (ADR-0004, ADR-0005):** the structure is School → Department → Program → Section. In this module `sectionId` identifies the **Section**, which belongs to one Program and carries its admission year, so Section A of 2025 and Section A of 2026 never share rosters, sessions or assignments. Admission year is an attribute, not an entity; there is no Batch, Division or Cohort. Thresholds use level `PROGRAM` with optional `programId` and `admissionYear` (null year = all years).

The application uses Route Handlers under `/api/v1/attendance` (no server actions for attendance). All routes need a valid session (`requireActor()`, otherwise 401), wrap `handle()`, and return `{ data }` on success or `{ error: { code, message, details? } }` on failure (400 validation, 403 forbidden, 404 not found, 409 conflict). Authorization is enforced in the service; "Module action" is the module permission (VIEW/CREATE/EDIT/EXPORT/MANAGE) checked via `authorizeModule`, plus the scope grant (`attendance:read` / `attendance:write`) from `src/lib/permissions/grants.ts`. See [permissions.md](permissions.md).

Dates are `YYYY-MM-DD`. Academic years look like `2025-26`.

| Method & route | Purpose | Module action / grant | Input |
|---|---|---|---|
| `GET /options` | Entry options (assigned subjects/sections) and filter options | VIEW | none |
| `GET /dashboard` | Totals, eligibility distribution, subject stats | VIEW / read | query: `academicYear, dept, program, year, section, semester, subject` |
| `GET /eligibility` | Student rows with eligibility | VIEW / read (`format=csv` needs EXPORT) | filters + `status`, `view=subject\|semester`, `format=json\|csv` |
| `GET /reports` | Grouped totals | VIEW / read (`csv` needs EXPORT) | filters + `groupBy=section\|program\|semester\|subject`, `format` |
| `GET /thresholds?history=true` | List thresholds | VIEW / read | none |
| `PUT /thresholds` | Save a threshold (closes the previous row) | MANAGE / write | `{ level, programId?, admissionYear?, departmentId?, subjectId?, minPercent 0–100 (≤2 decimals), note? }` |
| `DELETE /thresholds/{id}` | End a threshold | MANAGE / write | none |
| `GET /assignments` | `{ assignments, faculty }` | VIEW / read | none |
| `POST /assignments` | Assign faculty (201) | MANAGE / write | `{ facultyId, subjectId, sectionId, academicYear }` |
| `DELETE /assignments/{id}` | Remove assignment | MANAGE / write | none |
| `GET /sessions` | List sessions | VIEW / read | `subjectId, sectionId, semester, academicYear, status, page` |
| `POST /sessions` | Open or create (returns existing for same subject/section/date/slot) (201) | CREATE / write + assignment | `{ subjectId, sectionId, semester, academicYear, date, slot=1, topic? }` |
| `GET /sessions/{id}` | Session, roster, corrections, `canMark`, `canCorrect` | VIEW / read | none |
| `PUT /sessions/{id}/marks` | Save a draft | CREATE / write + assignment | `{ marks: [{ studentId, status }] }` |
| `POST /sessions/{id}/submit` | Save and submit; every roster student needs a status | CREATE / write + assignment | `{ marks }` |
| `POST /sessions/{id}/corrections` | Correct a submitted record (201) | EDIT / write + assignment | `{ studentId, status, reason (5–500 chars) }` |
| `GET /students/{id}` | Student's semesters, subjects, history, corrections | VIEW / read (self, or scope) | none |
| `GET /imports/template?format=xlsx\|csv` | Download template | CREATE / write | none |
| `POST /imports/preview` | Validate a file, saves nothing | CREATE / write | multipart: `academicYear, semester, sectionId, file` |
| `POST /imports/commit` | Re-validate and save in one transaction | CREATE / write | same multipart fields |

## Responses (key shapes)

Types are in `src/modules/attendance/shared.ts`.

- Subject row: `{ subjectId, subjectCode, subjectName, attended, conducted, percent | null, threshold | null, status, reason }`.
- Import preview: `{ fileName, fileHash, total, valid, invalid, duplicates, newSessions, blocking[], rows[] }`.
- Import outcome: `{ imported, skipped, sessionsCreated, sessionsSubmitted, preview }`.

## Errors worth knowing

- `400` "Mark at least one student", "Use the format YYYY-MM-DD", future date (> now + 24 h), inactive section/subject, subject semester mismatch, submit with incomplete roster, "Nothing can be imported" on commit.
- `403` not assigned to the subject and section; student reading another student; HoD reading another department; faculty saving thresholds.
- `409` session already submitted (use a correction); concurrent duplicate import (Prisma P2002).

## Examples

```http
POST /api/v1/attendance/sessions
{ "subjectId": "…", "sectionId": "…", "semester": 3, "academicYear": "2025-26", "date": "2025-08-18", "slot": 1 }

PUT /api/v1/attendance/thresholds
{ "level": "DEPARTMENT", "departmentId": "…", "minPercent": 75, "note": "Per institutional rule X" }

POST /api/v1/attendance/sessions/{id}/corrections
{ "studentId": "…", "status": "PRESENT", "reason": "Marked absent by mistake" }
```

## Class progress and analytics

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/v1/attendance/lectures/{id}/progress` | Syllabus standing, extras, note and edit history for one class. |
| PUT | `/api/v1/attendance/lectures/{id}/progress` | Replace the class's recorded progress: `{ actualDate, note?, subtopics: [{ id, complete? }], extras: [{ topicName, subtopicName? }] }`. Own teacher only; 409 if a subtopic was completed in another class. |
| GET | `/api/v1/attendance/analytics` | Scoped analytics. Query: `from`, `to`, `section`, `subject`, `batch`, `status`, `threshold`. |
