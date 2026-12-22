# Database schema

> **Terminology (ADR-0004, ADR-0005):** the structure is School → Department → Program → Section. In this module `sectionId` identifies the **Section**, which belongs to one Program and carries its admission year, so Section A of 2025 and Section A of 2026 never share rosters, sessions or assignments. Admission year is an attribute, not an entity; there is no Batch, Division or Cohort. Thresholds use level `PROGRAM` with optional `programId` and `admissionYear` (null year = all years).

Source of truth: `prisma/models/attendance.prisma`. Migration: `prisma/migrations/20261209091152_attendance_module`.

## New models

| Model (table) | Purpose | Unique constraints | Indexes |
|---|---|---|---|
| `AttendanceSession` (`attendance_session`) | One class of a subject for a section and date; `status` OPEN or SUBMITTED | `(subjectId, sectionId, sessionDate, slot)` | `(sectionId, semester)`, `(subjectId, semester, status)`, `(sessionDate)` |
| `AttendanceRecord` (`attendance_record`) | A student's status in a session | `(sessionId, studentId)` | `(studentId)` |
| `AttendanceCorrection` (`attendance_correction`) | Append-only change history: `fromStatus`, `toStatus`, `reason`, `correctedById`, `correctedBy` snapshot | none | `(sessionId)`, `(studentId, createdAt)` |
| `AttendanceThreshold` (`attendance_threshold`) | Minimum % by `level` (INSTITUTION, DEPARTMENT, PROGRAM, SUBJECT) with `effectiveFrom/To` | none (one open row per scope enforced in `config.ts`) | `(level, effectiveTo)`, department, program, subject |
| `FacultySubjectAssignment` (`faculty_subject_assignment`) | Faculty ↔ subject ↔ section ↔ academic year | `(facultyId, subjectId, sectionId, academicYear)` | `(facultyId)`, `(subjectId)` |

Enums: `AttendanceStatus` (PRESENT, LATE, ABSENT, EXCUSED), `AttendanceSessionStatus` (OPEN, SUBMITTED), `AttendanceThresholdLevel`.

## Foreign keys

- Session → Subject, Section: `Restrict` (deactivate, don't delete).
- Record, Correction → Session: `Cascade`; → StudentProfile: `Cascade`.
- Threshold → Department, Program, Subject: `Restrict`. Assignment → Subject, Section: `Restrict`.
- Actor columns (`createdById`, `markedById`, `submittedById`, `correctedById`, `facultyId`) are plain strings, deliberately without FK.

## Existing schema used (unchanged except back-relations)

`Subject`, `SubjectAllocation`, `StudentAcademicMapping` (academics); `Department`, `Program`, `Section`, `Semester` (institution); `StudentProfile` (students); `UserRole`, `RolePermission`, `ModuleRegistry` (access); `AuditLog`.

Back-relation fields were added to those models; no columns or tables were altered.

## Audit

Audit rows use `targetType: ATTENDANCE` and actions `ATTENDANCE_SESSION_CREATED`, `ATTENDANCE_SUBMITTED`, `ATTENDANCE_CORRECTED`, `ATTENDANCE_IMPORTED`, `ATTENDANCE_THRESHOLD_SAVED`, `ATTENDANCE_ASSIGNMENT_SAVED`, `ATTENDANCE_ASSIGNMENT_REMOVED`, `ATTENDANCE_EXPORTED`.

## ER diagram

See [diagrams/attendance-erd.mmd](diagrams/attendance-erd.mmd).

```mermaid
erDiagram
  Subject ||--o{ AttendanceSession : has
  Section ||--o{ AttendanceSession : has
  AttendanceSession ||--o{ AttendanceRecord : contains
  AttendanceSession ||--o{ AttendanceCorrection : history
  StudentProfile ||--o{ AttendanceRecord : has
  StudentProfile ||--o{ AttendanceCorrection : has
  Department |o--o{ AttendanceThreshold : scopes
  Program |o--o{ AttendanceThreshold : scopes
  Subject |o--o{ AttendanceThreshold : scopes
  Subject ||--o{ FacultySubjectAssignment : assigned
  Section ||--o{ FacultySubjectAssignment : assigned
  Program ||--o{ Section : contains
```

## Migration

`npm run db:migrate -- --name <what>` for local changes; `npm run db:deploy` elsewhere. The migration only adds tables, enums and indexes (no data changes). Never edit an applied migration.

## Class progress (migration `20261222100251_class_progress`)

`ClassProgress` (one per `LectureSession`, unique `lectureId`: teacher `facultyId`, `actualDate`, `note`) and `ClassExtraCoverage` (topic/subtopic names taught outside the syllabus; `voidedAt` instead of delete). Subtopic-level progress reuses `TeachingProgressRecord`. See `prisma/models/teaching-plans.prisma`.
