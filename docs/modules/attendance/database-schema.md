# Database schema

Source of truth: `prisma/models/attendance.prisma`. Migration: `prisma/migrations/20261209091152_attendance_module`.

## New models

| Model (table) | Purpose | Unique constraints | Indexes |
|---|---|---|---|
| `AttendanceSession` (`attendance_session`) | One class of a subject for a division and date; `status` OPEN or SUBMITTED | `(subjectId, divisionId, sessionDate, slot)` | `(batchId, divisionId, semester)`, `(subjectId, semester, status)`, `(sessionDate)` |
| `AttendanceRecord` (`attendance_record`) | A student's status in a session | `(sessionId, studentId)` | `(studentId)` |
| `AttendanceCorrection` (`attendance_correction`) | Append-only change history: `fromStatus`, `toStatus`, `reason`, `correctedById`, `correctedBy` snapshot | none | `(sessionId)`, `(studentId, createdAt)` |
| `AttendanceThreshold` (`attendance_threshold`) | Minimum % by `level` (INSTITUTION, DEPARTMENT, BATCH, SUBJECT) with `effectiveFrom/To` | none (one open row per scope enforced in `config.ts`) | `(level, effectiveTo)`, department, batch, subject |
| `FacultySubjectAssignment` (`faculty_subject_assignment`) | Faculty ↔ subject ↔ division ↔ academic year | `(facultyId, subjectId, divisionId, academicYear)` | `(facultyId)`, `(subjectId)` |

Enums: `AttendanceStatus` (PRESENT, LATE, ABSENT, EXCUSED), `AttendanceSessionStatus` (OPEN, SUBMITTED), `AttendanceThresholdLevel`.

## Foreign keys

- Session → Subject, Batch, Division: `Restrict` (deactivate, don't delete).
- Record, Correction → Session: `Cascade`; → StudentProfile: `Cascade`.
- Threshold → Department, Batch, Subject: `Restrict`. Assignment → Subject, Batch, Division: `Restrict`.
- Actor columns (`createdById`, `markedById`, `submittedById`, `correctedById`, `facultyId`) are plain strings, deliberately without FK.

## Existing schema used (unchanged except back-relations)

`Subject`, `SubjectAllocation`, `StudentAcademicMapping` (academics); `Department`, `Batch`, `Division`, `Semester` (institution); `StudentProfile` (students); `UserRole`, `RolePermission`, `ModuleRegistry` (access); `AuditLog`.

Back-relation fields were added to those models; no columns or tables were altered.

## Audit

Audit rows use `targetType: ATTENDANCE` and actions `ATTENDANCE_SESSION_CREATED`, `ATTENDANCE_SUBMITTED`, `ATTENDANCE_CORRECTED`, `ATTENDANCE_IMPORTED`, `ATTENDANCE_THRESHOLD_SAVED`, `ATTENDANCE_ASSIGNMENT_SAVED`, `ATTENDANCE_ASSIGNMENT_REMOVED`, `ATTENDANCE_EXPORTED`.

## ER diagram

See [diagrams/attendance-erd.mmd](diagrams/attendance-erd.mmd).

```mermaid
erDiagram
  Subject ||--o{ AttendanceSession : has
  Batch ||--o{ AttendanceSession : has
  Division ||--o{ AttendanceSession : has
  AttendanceSession ||--o{ AttendanceRecord : contains
  AttendanceSession ||--o{ AttendanceCorrection : history
  StudentProfile ||--o{ AttendanceRecord : has
  StudentProfile ||--o{ AttendanceCorrection : has
  Department |o--o{ AttendanceThreshold : scopes
  Batch |o--o{ AttendanceThreshold : scopes
  Subject |o--o{ AttendanceThreshold : scopes
  Subject ||--o{ FacultySubjectAssignment : assigned
  Division ||--o{ FacultySubjectAssignment : assigned
  Batch ||--o{ FacultySubjectAssignment : assigned
```

## Migration

`npm run db:migrate -- --name <what>` for local changes; `npm run db:deploy` elsewhere. The migration only adds tables, enums and indexes (no data changes). Never edit an applied migration.
