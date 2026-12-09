# Module: Academic Operations (`src/modules/academic-operations`)

**Purpose:** lecture planning, semester calendar, auto-fill timetable (preview → publish), rescheduling / cancellation / extra classes, completion tracking, progress and pace alerts.
**Owns:** `Room`, `AcademicCalendar` (+ slots, weekly pattern, holidays), `SubjectLecturePlan`, `PlannedSession`, `TimetableGeneration` (+ entries), `LectureSession`, `LectureChange`, `AlertConfig` — `prisma/models/scheduling.prisma`.
**Roles:** new institutional role `ACADEMIC_COORDINATOR` (seed: `coordinator@example.edu`); Administrator has full access; Faculty complete their own lectures; students read their own division.
**Permissions:** `schedule:read`, `schedule:write` (department scope), `schedule:complete` (own lectures); module actions VIEW / CREATE / EDIT / MANAGE. Sensitive operations are audited (16 `SCHEDULE_*` actions).
**API:** `/api/v1/academic-operations/*` (rooms, calendars, plans, generation, lectures, overview, changes, options, alert-config).
**Depends on:** institution, academics (subjects), attendance (faculty assignments, eligibility report), students, access, audit.

## Rules

- A timetable is **never auto-published**. `generateDraft` stores a preview (and unscheduled/conflict report); `publishDraft` re-validates against live bookings and creates `LectureSession` rows. Regenerating replaces the draft.
- Published or completed lectures are never overwritten by generation or replanning. Replans only move future `SCHEDULED` lectures.
- A planned session has at most one live lecture, enforced inside a transaction guarded by a global advisory lock.
- Conflicts (holiday, slot pattern, calendar bounds, faculty, division, room) are checked by date + time overlap across calendars; violations return 409.
- Extra classes never reduce pending requirements until explicitly converted to a planned session.
- `originalDate` is preserved across reschedules; every change writes a `LectureChange` row.
- Progress, health and attendance-risk figures are derived from persisted rows; thresholds come from `AlertConfig` (department → institution → documented defaults). No mock data.
- Notifications: schedule events are emitted in-process (`onScheduleEvent`); no delivery channel is implemented yet.

## Known limitations / deviations

- Faculty availability is limited to existing bookings; no separate availability model.
- Faculty cannot set a "Rescheduled" status; rescheduling is a coordinator action. Faculty use Completed / Not conducted / issue report.
- Capacity shortfall is computed per plan and ignores competition from other subjects (conservative approximation).
- Attendance-risk in the overview is limited to 25 plans with completed lectures and needs attendance access.

## Help and References

Academic Operations reuses the Help Center (no separate help system). Guides live in `src/modules/help/content/guides-academic-operations.ts`, are visible to anyone with View on the module, and are reachable from each page's help link and the compact References area (`HelpReferences`) at the bottom of every page:

- `/help/guides/ao-overview`: required / scheduled / completed / pending / extra, Theory vs Practical, pace statuses
- `ao-plans`: lecture plans and the effect of plan edits
- `ao-calendar`: semester dates, working days, weekly slot pattern, holidays, rooms
- `ao-timetable`: preview → publish, conflicts, faculty availability
- `ao-schedule`: reschedule, cancel with shift preview, add classes, shift, reassign
- `ao-extra-classes`, `ao-progress`, `ao-alerts` (thresholds, capacity shortfall, attendance risk), `ao-changes` (history and audit), `ao-my-lectures`

Keep these guides in step with the behaviour described above; document only implemented features.

## Tests

`tests/unit/scheduling-engine.test.ts`, `tests/unit/scheduling-calc.test.ts`, `tests/integration/academic-operations.test.ts` (needs the local DB).
