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

## Section weekly calendars, special days and calendar status

- **Hierarchy.** The calendar's slots (`AcademicTimeSlot`), default weekly pattern (`SemesterWeeklySchedule`) and holidays are the department defaults. `SectionCalendarAssignment.weeklyMode` is `INHERIT` (default; behaves exactly as before) or `CUSTOM`, in which case only the section's `SectionWeeklySlot` rows (weekday, slot, pattern) apply. A CUSTOM section with no cells has no lecture opportunities. Sections choose slots of the shared grid; they cannot define slot times. Section date windows are separate and unchanged.
- **Engine.** `CalendarInput.sectionWeekly` (by section id), `weeklyFor`, `patternWeekday` and `enumerateInstances(calendar, sectionId)` give each section its own opportunities; `findConflicts` judges a placement against the section's own pattern. Generation, replans, slot suggestions, the overview's capacity and the readiness figures all go through the same functions.
- **Special working days.** `AcademicHoliday.kind = SPECIAL_WORKING` with `followsWeekday`: the date is a working day using that weekday's pattern (the section's own cells for CUSTOM sections). It is not a holiday and may not overlap a holiday, vacation or non-working range (the calendar form refuses it); on its own date it takes precedence over the working-day and holiday checks.
- **Impact.** `computeCalendarImpact` (`calendar-impact.ts`) runs the engine's `findConflicts` for every SCHEDULED and COMPLETED lecture against the proposed calendar and reports those outside the dates or working days (`CALENDAR`), on a day off (`HOLIDAY`) or in a slot or pattern that no longer applies (`PATTERN`). It is used by `saveCalendar` before any row is deleted or recreated, by `saveSectionWeekly` and by import commits. Scheduled lectures need `acknowledgeImpact` (otherwise 409 with `details.impact`); completed ones are informational. Nothing is ever moved or cancelled. Section date overrides keep their own `computeImpact`.
- **Guards.** A slot used by a `SectionWeeklySlot` cannot be removed or turned into a break. Lecture slots whose length differs from `lectureMinutes` produce warnings (`CalendarView.warnings`), never errors. `validateSectionWeekly` (`section-weekly.ts`) is the single validation path for manual saves and imports: slots must be lecture slots of the calendar, weekdays working days, no duplicates, the section in the calendar's department and active, at least one slot, and capacity against the section's planned lectures (a shortfall is a warning).
- **Excel import** (`calendar-import.ts`, `POST /calendars/[id]/imports/preview`, `.../[importId]/validate`, `.../[importId]/commit`, `GET .../imports/template`). Sheets `Section`, `Slots`, `Weekly`. The preview is parsed on the server and stored (`CalendarImport`) with its issues; problems carry sheet, row and a scope (`IDENTITY` and `SLOTS` must be fixed in the file or the calendar, `CELLS` can be corrected). Commit re-reads the stored parse, re-checks section, year, semester and slot times against the calendar as it is now, and sends the file's cells or the corrections through `applySectionWeekly` in one transaction, so a failed import saves nothing. Submitted cells are never trusted as parsed data. Previews expire after 24 hours.
- **Status.** `SemesterCalendar.status`: `DRAFT` (no generating or publishing), `ACTIVE`, `LOCKED` (calendar, section-date, section-weekly and import changes need an administrator; only an administrator can unlock; generating from a locked calendar is allowed). Existing calendars are `ACTIVE`. Enforced in the services.

## Readiness, scoped generation, revisions and preferences

- **One computation.** `planGeneration` (`generation-plan.ts`) is the only place a timetable is computed (the deterministic engine in `engine.ts`). `generateDraft` and the readiness dry run call it with the same options, so the forecast equals the draft.
- **Readiness** (`readiness.ts`, `POST /generation/readiness`). `assessSetup` returns **blockers** (calendar `DRAFT`, no lecture slots, inactive section, a section with no slot in its dates, plan faculty no longer assigned (the `assertTeaches` rule in bulk), inactive or missing room, teaching plan/lecture requirement mismatch) and **warnings** (subject assigned but no plan, empty plan, room of another department, planned duration longer than the slots, slot length differing from `lectureMinutes`, capacity shortfall, relaxed preferences). `computeReadiness` adds the dry run: per plan and section the remaining sessions, free slots (pooled, after existing bookings), an estimated shortfall and the exact expected placed / unscheduled. A shortfall is a warning while something can be placed; with nothing placeable (`NOTHING_SCHEDULABLE`) it is a blocker. `generateDraft` refuses (409, `details.blockers`) on the same conditions. Only plans with a problem are excluded from the forecast.
- **Scopes.** `generateDraft` takes optional `sectionIds`. `TimetableGeneration.sectionId` holds a single section, `params.sectionIds` several; both absent means the whole department (every older draft). A new draft replaces only a draft of exactly the same scope; any other overlapping draft gives a 409. The version counter stays one per calendar. Drafts never touch published lectures.
- **Revisions.** `generateRevision({ basedOnId, mode: "NEW_ONLY" })` (`POST /generation/[id]/revision`) takes a published generation, uses its scope, plans only sessions without a live lecture and stores `basedOnId` (audit `TIMETABLE_REVISION_CREATED`). It never moves a published lecture. `REVISION_MODES` is the extension point for a later `REVISE`; it is deliberately not implemented.
- **Unscheduled reasons.** Every unscheduled session carries `reason` (`NO_CAPACITY` / `SEQUENCE_BLOCKED`, unchanged) plus `cause` and `detail`: `NO_SLOTS`, `NO_COMPATIBLE_SLOT`, `SLOTS_EXHAUSTED`, `FACULTY_BUSY`, `SECTION_BUSY`, `ROOM_BUSY` or `SEQUENCE_BLOCKED`.
- **Soft preferences.** `GenerateInput.soft` (`SoftConstraints`: `maxSameSubjectPerDay`, `spreadWindowDays`, weights for same-subject-per-day, gaps, weekly balance and spread). They rank only candidates the hard checks already accept (`finder.scan`), cost ties keep the earliest slot, and if they would leave more sessions unplaced than the plain engine, the plain result is used (`report.soft.relaxed`). Without `soft` the output is identical to the plain engine. Unmet preferences are listed in `report.soft.violations`. The generation API turns them on with `softPreferences: true` (off by default, so existing callers are unchanged); `DEFAULT_SOFT` is what it applies.
- **Duration.** `enforceDuration` exists in the engine (a session is only placed in a slot at least as long as its planned minutes) but is **off** and not exposed. Planned minutes are an estimate of teaching time, so durations only produce readiness warnings until existing data has been checked.
- **Capacity estimate.** Overview health pools a section's unscheduled sessions against the slots free for the section and, separately, for each faculty member (`sectionShortfall` in `calc.ts`), instead of judging each plan alone. The readiness dry run is the exact figure.
- **Faculty unavailability** (`unavailability.ts`, `/faculty-unavailability`). A deny-list: faculty are available unless a `FacultyUnavailability` period (date range, optional weekday and time window, reason) says otherwise. `loadBusy` turns the periods into ordinary faculty bookings, so generation, rescheduling, reassignment, restore and publishing respect them through `BusyIndex` with no second mechanism. Saving a period reports (never moves) the scheduled lectures it affects. Managed by the faculty member's department coordinator; faculty see their own.

## Teaching plans and syllabus progress

- **Master vs section.** A published `LecturePlanVersion` (Subject Management) carries a **Module → Topic → Subtopic** hierarchy (`TeachingPlanModule/Topic/Subtopic`, version-owned). Each subtopic has a planned lecture number. Saving the hierarchy regenerates the flat `LecturePlanVersionTopic` rows, one per distinct planned lecture, so lecture demand has **one source**; the engine and legacy flat consumers are unchanged. `createPlan` with a structured version snapshots it into `SectionPlanTopic` / `SectionPlanSubtopic` rows plus one `PlannedLectureSession` per planned lecture; each subtopic points at its planned session by id, so the display number is never an identity. `versionId` stays for traceability; audit `TEACHING_PLAN_SNAPSHOT_CREATED`. Later master versions never touch snapshots.
- **Reconciliation.** `assertPlansReconciled` (called by `generateDraft`) compares per plan the distinct planned lectures of live subtopics with the planned sessions, by Theory/Practical; a mismatch returns 409 listing both numbers. Nothing is chosen silently. Structured plans reject flat session edits and `addClasses` (409); use the section teaching plan (`teaching.ts`): add/rename/remove topics and subtopics, move a subtopic to another planned lecture (a new lecture number creates a session, an emptied one is removed). Subtopics with progress cannot be moved or removed; ones with only voided history are archived. Audit `TEACHING_PLAN_SECTION_CUSTOMIZED`.
- **Progress (per subtopic).** `TeachingProgressRecord` is one row per subtopic per delivered lecture. `plannedSessionId` is the **planned lecture** of the subtopic and is never overwritten; `lectureId` is the **actual lecture** in which it was taught. A partial unique index on `subtopicId WHERE voidedAt IS NULL AND isFinal` plus the schedule advisory lock make duplicate or concurrent completion impossible (409). There is no sequence check: any subtopic, including one planned for a later lecture, can be marked. `completeLecture` accepts `taughtSubtopics: [{ id, complete? }]` or `noSyllabusTopic`; nothing is recorded automatically when a lecture is completed. Optional multi-session tracking: a subtopic with `expectedSessions > 1` may receive `complete: false` records (partial sessions); the final record completes it. Explicit subtopics require the lecture's own faculty. Topic and module completion is derived from their subtopics, never stored. Corrections are an explicit, audited **void** with a reason (`schedule:write` in the department); records are never edited, and a voided subtopic can be taught again.
- **Metrics** (`teaching-calc.ts`, pure). **Syllabus coverage** = completed subtopics ÷ total subtopics (archived excluded); when a multi-session subtopic has partial sessions it earns `sessions ÷ expectedSessions` (never full credit before its final record) and the UI says so. **Schedule completion** = completed scheduled lectures ÷ scheduled lectures, cancelled excluded. **Syllabus pace** = actual coverage % − expected % (subtopics whose planned lecture date ≤ today), in percentage points; it is not derived from lectures held. Out-of-order = completed while an earlier planned subtopic is pending; different-lecture = taught in a lecture other than the planned one. Voided records are ignored. Page: `/academic-operations/teaching`; API: `GET /api/v1/academic-operations/teaching-progress`.
- **Regeneration** never touches completed lectures or published history (existing safeguards); a unit completed out of its slot stays counted.

## Progress measures

Two paces exist and are labelled exactly so everywhere (never just "pace"):

- **Schedule pace** (`calc.ts`, lecture-based): required lectures completed against the required lectures *due by today*. A required session with a lecture is due on its `originalDate`; rescheduling does not change it. A session with no lecture at all is due on the date the even spread of the plan over the section's semester window gives it (the same target the generator aims for), so unscheduled sessions cannot hide a backlog. Feeds the On track / Attention / Critical statuses.
- **Syllabus pace** (`teaching-calc.ts`, subtopic-based): subtopic coverage against the coverage planned by today.

The formulas are not merged.

## Required versus extra classes

- **BASELINE (required)** lectures are linked to a planned session and are the only ones that count towards required, scheduled, completed and pending lectures and Schedule pace. Rescheduling keeps the planned-session identity.
- **EXTRA** lectures count only in extra scheduled / extra completed. They never reduce pending required lectures (40 required, 35 completed required, 5 extra completed is 35/40). Conversion to a required session is an explicit, audited action (`convertExtraClass`).
- Subtopics a faculty member records while completing an EXTRA lecture of a structured plan count towards **syllabus coverage** (`recordTeachingProgress` does not look at `kind`) without changing required lecture completion.

## Faculty scoping, student redaction and plan faculty changes

- `isFacultyOnly(actor)` (`scope.ts`): the FACULTY role without any other role granting department-wide or institution-wide `schedule:read`. Such users are forced, server-side, to their own lectures (`facultyId`), plans (`facultyId`), progress, syllabus progress, filter options and change history; a `faculty` request parameter can narrow but never widen the result. Direct plan and teaching-plan reads of another faculty's plan are refused (403).
- `toStudentView` (`data.ts`) blanks issue reports, staff remarks, completion time and the attendance-session link in lecture lists returned to students. Subject, faculty, time, room, status, extra reason and reschedule markers stay. Students receive no change history.
- **Plan faculty change.** `POST /plans/[id]/faculty-preview` (`previewPlanFacultyChange`) classifies the plan's future SCHEDULED required lectures as *updatable* (still follow the plan faculty), *overridden* (individually reassigned: a `REASSIGNED` change exists or the faculty already differs) or *clashing* (the new faculty is booked). `PATCH /plans/[id]` accepts `propagate: "NONE" | "FUTURE_UNCHANGED"` (default `NONE`) and `acknowledgeImpact`; propagating while lectures would change returns a 409 with `details.impact` until acknowledged. Applying runs under `lockSchedule`, writes a `REASSIGNED` `LectureChange` per lecture and one `PLAN_FACULTY_PROPAGATED` audit event. Completed lectures and extra classes are never changed.
- `restoreLecture` (`POST /lectures/[id]/restore`): CANCELLED / NOT_CONDUCTED back to SCHEDULED in the old or a new slot, validated like any booking, topic order kept; refused while the planned session has another live lecture. `changeRoom` (`POST /lectures/[id]/room`): active, same-department (or shared), free room only. Both write a `LectureChange` (`RESTORED`, `ROOM_CHANGED`) and an audit event.

## Change history

`listHistory` (`history.ts`) merges `LectureChange` rows with schedule-level `AuditLog` rows (`HISTORY_AUDIT_ACTIONS`: timetable generated/published, calendar and section-date saves, plan saved/deleted, shifts, teaching-plan customisation, plan faculty propagation). Lecture-level audit actions are excluded because each is already a `LectureChange`, so nothing appears twice. The audit log has no department column, so each event's department is resolved at read time from its target (plan, calendar or generation); deleted plans carry `departmentId` in the audit changes. Scope: students none, faculty-only their own lectures and plans, others their departments. Known limit: schedule events are read from the latest few hundred audit rows before scoping.

## Known limitations / deviations

- Faculty availability is the deny-list above (existing bookings plus recorded unavailability); there are no preferences or working-hour rules, and there is no screen for unavailability yet (API and service only).
- Faculty cannot set a "Rescheduled" status; rescheduling is a coordinator action. Faculty use Completed / Not conducted / issue report.
- Capacity shortfall is computed per plan and ignores competition from other subjects (conservative approximation).
- Calendar and section-calendar changes have no separate impact-preview endpoint (the 409 carries it); lectures that no longer fit stay until the coordinator reschedules them. Unscheduled-session messages say "semester" generically.
- Section weekly calendars do not yet model breaks or non-teaching periods of their own (those come from the shared slot grid).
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
