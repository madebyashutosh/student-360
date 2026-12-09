# Module: Attendance (`src/modules/attendance`)

**Purpose:** subject-wise attendance, calculated percentages, configurable eligibility thresholds, import, corrections and reports. **Owns:** AttendanceSession, AttendanceRecord, AttendanceCorrection, AttendanceThreshold, FacultySubjectAssignment.
**Rules:** percentage and eligibility are computed in the service from submitted sessions, never stored or edited; no hardcoded threshold.
**Permissions:** `attendance:read` (self/assigned/department/all), `attendance:write` (Faculty in department with a subject assignment, Administrator); module actions VIEW / CREATE / EDIT / EXPORT / MANAGE.
**API:** `/api/v1/attendance/*`.
**Depends on:** students, institution, academics (subjects, allocations, file parsing), access, audit. **Status:** implemented.

Full documentation: [attendance/README.md](attendance/README.md).
