# Module: Attendance (`src/modules/attendance`)

**Purpose:** subject-wise attendance, calculated percentages, configurable eligibility thresholds, import, corrections and reports. **Owns:** AttendanceSession, AttendanceRecord, AttendanceCorrection, AttendanceThreshold, FacultySubjectAssignment.
**Rules:** percentage and eligibility are computed in the service from submitted sessions, never stored or edited; no hardcoded threshold.
**Subject context:** subjects are universal. Sessions, imports and faculty assignments are validated against Subject Offerings (department, semester, optional program/admission year/section/academic year), never the subject's home semester or department; see `docs/modules/subjects.md` › Attendance and offerings. The landing page ends with the shared References block (`getAreaReferences`).
**Permissions:** `attendance:read` (self/assigned/department/all), `attendance:write` (Faculty in department with a subject assignment, Administrator); module actions VIEW / CREATE / EDIT / EXPORT / MANAGE.
**Teacher experience:** FACULTY-only users get a calendar of their own timetable classes, My sections and History, and can mark only scheduled, assigned classes; see [attendance/README.md](attendance/README.md#teacher-experience).
**API:** `/api/v1/attendance/*`.
**Depends on:** students, institution, academics (subjects, allocations, file parsing), access, audit. **Status:** implemented.

Full documentation: [attendance/README.md](attendance/README.md).
