# Module: Attendance (`src/modules/attendance`)

**Purpose:** subject-wise attendance and eligibility. **Owns:** AttendanceSession, AttendanceRecord.
**Rules:** percentage and eligibility (threshold configurable) computed in the service, never in the UI; no timetable features.
**Permissions:** `attendance:read` (self/assigned/department/all), `attendance:write` (Faculty in department, Administrator).
**API:** `/api/v1/attendance/sessions`, `/api/v1/students/{id}/attendance`.
**Depends on:** students, institution (subjects), audit. **Status:** not implemented.
