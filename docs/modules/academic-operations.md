# Module: Academic Operations (`src/modules/academic-operations`)

**Purpose:** lecture planning, semester calendar, auto-fill timetable (preview → publish), rescheduling / cancellation / extra classes, completion tracking, progress and pace alerts.
**Owns:** `Room`, `AcademicCalendar` (+ slots, weekly pattern, holidays, `SectionCalendarAssignment`), `SubjectLecturePlan`, `PlannedSession`, `TimetableGeneration` (+ entries), `LectureSession`, `LectureChange`, `AlertConfig` — `prisma/models/scheduling.prisma`.
**Roles:** new institutional role `ACADEMIC_COORDINATOR` (seed: `coordinator@example.edu`); Administrator has full access; Faculty complete their own lectures; students read their own section.
**Permissions:** `schedule:read`, `schedule:write` (department scope), `schedule:complete` (own lectures); module actions VIEW / CREATE / EDIT / MANAGE. Sensitive operations are audited (19 `SCHEDULE_*` actions, incl. `SCHEDULE_SECTION_DATES_CREATED/_UPDATED/_RESET`).
**API:** `/api/v1/academic-operations/*` (rooms, calendars, `calendars/[id]/sections`, plans, generation, lectures, overview, changes, options, alert-config).
**Depends on:** institution, academics (subjects), attendance (faculty assignments, eligibility report), students, access, audit.

## Rules

- A timetable is **never auto-published**. `generateDraft` stores a preview (and unscheduled/conflict report); `publishDraft` re-validates against live bookings and creates `LectureSession` rows. Regenerating replaces the draft.
- Published or completed lectures are never overwritten by generation or replanning. Replans only move future `SCHEDULED` lectures.
- A planned session has at most one live lecture, enforced inside a transaction guarded by a global advisory lock.
- Conflicts (holiday, slot pattern, calendar bounds, faculty, section, room) are checked by date + time overlap across calendars; violations return 409.
- Extra classes never reduce pending requirements until explicitly converted to a planned session.
- `originalDate` is preserved across reschedules; every change writes a `LectureChange` row.
- Progress, health and attendance-risk figures are derived from persisted rows; thresholds come from `AlertConfig` (department → institution → documented defaults). No mock data.
- Notifications: schedule events are emitted in-process (`onScheduleEvent`); no delivery channel is implemented yet.

## Section date overrides

One calendar serves every section of its department/year/semester. `SectionCalendarAssignment` (unique per calendar + section, migration `section_calendar_dates`) optionally overrides **only** the start and/or end date; slots, working days, weekly pattern and holidays stay shared.

- **Inheritance:** effective start/end = section override, otherwise the calendar default. A section with no row, or a row with both overrides null, inherits. Editing the calendar defaults moves inherited sections and leaves custom dates alone. Overrides may extend beyond the defaults; a range must have start ≤ end and span ≤ 366 days.
- **Setup:** creating a calendar accepts `sectionIds` (inherit-only rows). Editing a calendar shows a section table (Default/Custom, Edit dates, Reset to default, bulk apply, add section). API: `GET/PUT /calendars/[id]/sections` (PUT with `startDate`/`endDate` null resets that bound).
- **Generation:** each section's sessions are spread across and restricted to its effective window; `findConflicts` (generate, publish re-validation, reschedule, replan, suggestions) flags dates outside it as `CALENDAR` conflicts. Faculty/room/section clash checks remain global across sections and calendars. Progress capacity shortfall counts only free slots inside the section window.
- **Safety:** changing dates (section or calendar defaults) never moves, cancels or deletes lectures. If `SCHEDULED` lectures fall outside the new range the API returns 409 with `details.impact`; the coordinator must resubmit with `acknowledgeImpact: true` after reviewing the preview. Completed lectures are reported but never touched. Writes take the schedule advisory lock and are audited per section.
- **Authorization:** `authorizeDepartmentWrite` (Administrator or the department's Academic Coordinator); sections must belong to the calendar's department.

## Teaching plans and syllabus progress

- **Master vs section.** A published `LecturePlanVersion` (Subject Management) carries a **Module → Topic → Subtopic** hierarchy (`TeachingPlanModule/Topic/Subtopic`, version-owned). Each subtopic has a planned lecture number. Saving the hierarchy regenerates the flat `LecturePlanVersionTopic` rows, one per distinct planned lecture, so lecture demand has **one source**; the engine and legacy flat consumers are unchanged. `createPlan` with a structured version snapshots it into `SectionPlanTopic` / `SectionPlanSubtopic` rows plus one `PlannedLectureSession` per planned lecture; each subtopic points at its planned session by id, so the display number is never an identity. `versionId` stays for traceability; audit `TEACHING_PLAN_SNAPSHOT_CREATED`. Later master versions never touch snapshots.
- **Reconciliation.** `assertPlansReconciled` (called by `generateDraft`) compares per plan the distinct planned lectures of live subtopics with the planned sessions, by Theory/Practical; a mismatch returns 409 listing both numbers. Nothing is chosen silently. Structured plans reject flat session edits and `addClasses` (409); use the section teaching plan (`teaching.ts`): add/rename/remove topics and subtopics, move a subtopic to another planned lecture (a new lecture number creates a session, an emptied one is removed). Subtopics with progress cannot be moved or removed; ones with only voided history are archived. Audit `TEACHING_PLAN_SECTION_CUSTOMIZED`.
- **Progress (per subtopic).** `TeachingProgressRecord` is one row per subtopic per delivered lecture. `plannedSessionId` is the **planned lecture** of the subtopic and is never overwritten; `lectureId` is the **actual lecture** in which it was taught. A partial unique index on `subtopicId WHERE voidedAt IS NULL AND isFinal` plus the schedule advisory lock make duplicate or concurrent completion impossible (409). There is no sequence check: any subtopic, including one planned for a later lecture, can be marked. `completeLecture` accepts `taughtSubtopics: [{ id, complete? }]` or `noSyllabusTopic`; nothing is recorded automatically when a lecture is completed. Optional multi-session tracking: a subtopic with `expectedSessions > 1` may receive `complete: false` records (partial sessions); the final record completes it. Explicit subtopics require the lecture's own faculty. Topic and module completion is derived from their subtopics, never stored. Corrections are an explicit, audited **void** with a reason (`schedule:write` in the department); records are never edited, and a voided subtopic can be taught again.
- **Metrics** (`teaching-calc.ts`, pure). **Syllabus coverage** = completed subtopics ÷ total subtopics (archived excluded); when a multi-session subtopic has partial sessions it earns `sessions ÷ expectedSessions` (never full credit before its final record) and the UI says so. **Schedule completion** = completed scheduled lectures ÷ scheduled lectures, cancelled excluded. **Teaching pace** = actual coverage % − expected % (subtopics whose planned lecture date ≤ today), in percentage points; it is not derived from lectures held. Out-of-order = completed while an earlier planned subtopic is pending; different-lecture = taught in a lecture other than the planned one. Voided records are ignored. Page: `/academic-operations/teaching`; API: `GET /api/v1/academic-operations/teaching-progress`.
- **Regeneration** never touches completed lectures or published history (existing safeguards); a unit completed out of its slot stays counted.

## Known limitations / deviations

- Faculty availability is limited to existing bookings; no separate availability model.
- Faculty cannot set a "Rescheduled" status; rescheduling is a coordinator action. Faculty use Completed / Not conducted / issue report.
- Capacity shortfall is computed per plan and ignores competition from other subjects (conservative approximation).
- Section date overrides have no separate impact-preview endpoint (the 409 carries it); lectures already outside a new window stay until the coordinator reschedules them. Unscheduled-session messages say "semester" generically.
- Teaching plans: the former Submodule level cannot be represented and is kept as a read-only legacy table (old lecture units became one subtopic each, named by the unit title or `Topic (lecture i/n)`); module-less topics migrated into a module named "General"; subject category is not enforced against subtopic types; the Excel import is `.xlsx` only; a lecture holds a single type; correction is void-only.
- Attendance-risk in the overview is limited to 25 plans with completed lectures and needs attendance access.

## Help and References

Academic Operations reuses the Help Center (no separate help system). Guides live in `src/modules/help/content/guides-academic-operations.ts`, are visible to anyone with View on the module, and are reachable from each page's help link and the compact References area (`HelpReferences`) at the bottom of every page:

- `/help/guides/ao-overview`: required / scheduled / completed / pending / extra, Theory vs Practical, pace statuses
- `ao-plans`: lecture plans and the effect of plan edits
- `ao-calendar`: semester dates, working days, weekly slot pattern, holidays, rooms
- `ao-timetable`: preview → publish, conflicts, faculty availability
- `ao-schedule`: reschedule, cancel with shift preview, add classes, shift, reassign
- `ao-extra-classes`, `ao-progress`, `ao-alerts` (thresholds, capacity shortfall, attendance risk), `ao-changes` (history and audit), `ao-my-lectures`, `ao-teaching-plans` (master vs section plans, progress, coverage / schedule completion / pace)

Keep these guides in step with the behaviour described above; document only implemented features.

## Tests

`tests/unit/scheduling-engine.test.ts`, `tests/unit/scheduling-calc.test.ts`, `tests/integration/academic-operations.test.ts`, `tests/unit/teaching-plans.test.ts`, `tests/integration/teaching-plans.test.ts` (need the local DB).

## Relationship to Subject Management

Reusable, versioned lecture plans belong to the **subject** (`docs/modules/subjects.md`). The `SubjectLecturePlan` described above is the per-section plan (a section belongs to one program and admission year, so same-label sections of other admission years are never mixed): `createPlan` accepts an optional `versionId` of a **published** version and copies its topics into the plan; later versions do not change existing section plans. Plans without `versionId` (all pre-existing ones) behave as before. The Academic Calendar page (`/academic-operations/calendar`) has its own sidebar entry; the Calendar tab was removed from this module's tab bar. Navigation: `docs/architecture/information-architecture.md`.

## Deletion

Deleting a section lecture plan removes its planned sessions and the timetable entries beneath them; removing a planned session removes its entries. Both show the impact confirmation; conducted lectures block the delete. See `docs/architecture/cascade-deletion.md`.
