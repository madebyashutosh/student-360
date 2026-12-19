# Module: Subject Management (`src/modules/subjects`)

**Purpose:** one universal subject catalogue, where each subject is offered, and versioned lecture plans. Not an LMS: no delivery or student progress.
**Owns** (`prisma/models/subjects.prisma`; `Subject` stays in `academics.prisma`): `SubjectOffering`, `SubjectPrerequisite`, `LecturePlanVersion`, `LecturePlanVersionTopic`; `Subject` gained `description`, `category`, `isActive`, `createdById`, `updatedById`; archiving a subject sets `isActive = false`.
**Registry:** `subject-management`, route `/subjects`, actions VIEW / CREATE / EDIT / DELETE / APPROVE / MANAGE.

## Faculty assignments

- **Where:** Subject Management → **Faculty Assignments** (`/subjects?tab=assignments`), shown only with the Manage action. It owns the UI for `FacultySubjectAssignment` (faculty, subject, section, academic year; unique per combination, so one faculty member can teach many subjects and sections and several can share one subject and section).
- **Services and API:** unchanged code in `src/modules/attendance/config.ts` (`assignFaculty`, `removeAssignment`, `listManagedAssignments`, `getAssignmentOptions`, `listFaculty`) behind the unchanged `/api/v1/attendance/assignments` URLs, kept there because attendance and Academic Operations read the same rows. Validation is unchanged: active Faculty user in the subject's department, an active offering that applies to the section, active subject and section. Audit actions keep their `ATTENDANCE_ASSIGNMENT_*` names so history stays continuous.
- **Authorization (changed):** every assignment read and write needs `subject-management` **Manage** plus a `schedule:write` grant covering the department (`authorizeSubjects`). Attendance Manage no longer reaches them. Administrators hold both; Academic Coordinators have `schedule:write` for their department but get Manage only if an administrator grants it under Access Control. Attendance and Academic Operations still read the rows (`authorizeSessionWrite`, `assertTeaches`, `listEligibleFaculty`).
- **Removing** an assignment deletes only that row; lecture plans, lectures and attendance stay. A plan whose faculty member is no longer assigned is reported by generation readiness (`FACULTY_NOT_ASSIGNED`) until reassigned.

## Subjects

- A subject is one institution-wide record. Codes are unique across the institution, case- and punctuation-insensitive for new subjects (`assertUniversalCode`, `normalizeCode`). `Subject.departmentId` and `semester` remain the **home** department and typical semester (legacy-compatible); applicability lives in offerings.
- Duplicates are only reported (`findDuplicateCandidates`, `GET /subjects/duplicates`); nothing is auto-merged.
- Archive or delete: `getSubjectUsage` summarises offerings, allocations, results, attendance, faculty assignments, section plans, lectures, plan versions and prerequisite links. Archiving is blocked while scheduled or completed lectures use the subject; deleting is blocked by any use or any published/archived version.
- Writes need the module action **and** `academics:write` in the home department (`authorizeCatalogueWrite`). Reads need module View.

## Offerings

`SubjectOffering(subjectId, departmentId, programId?, admissionYear?, sectionId?, semester, academicYear?)` with a `scopeKey` (`departmentId|programId|semester|admissionYear|sectionId|academicYear`, `-` for null) unique per subject, so the same context cannot be offered twice; archived offerings are re-activated rather than duplicated. Creating a subject (or via the legacy academics endpoint) creates its first offering. Attendance and subject allocation use the offering as the academic context (see below).

### Attendance and offerings

An attendance session, import row or faculty assignment is valid only when an **active offering** of the subject applies: same department (of the section's program, or the student's), same semester, and program / admission year / section / academic year either unrestricted (null) or equal (`findApplicableOfferings`). The department for authorization, thresholds and scoping is the section's program's (or the student's), never `Subject.departmentId`. `allocateSubjects` derives the department from the students and requires an active offering in that department and semester. Sessions with no applicable offering are rejected with a 400 that points to Subject Management › Offerings. History is unaffected: sessions and records keep their own section, semester and year, so archiving an offering stops new attendance without hiding old data.

## Lecture plan versions

- Belong to the subject (`LecturePlanVersion`), not to a section. States: DRAFT → PUBLISHED → ARCHIVED.
- At most **one draft and one published** version per subject (partial unique indexes `lecture_plan_version_one_draft` / `_one_published`). Version numbers increase from the highest in use; a discarded draft's number may be reused.
- Only drafts are editable. Publishing needs a change summary and at least one topic, records who and when, and archives the previous published version atomically. Published/archived versions are never edited or deleted. A revision (`basedOnVersionId`, default the published one) copies its topics into a new draft.
- Drafts, archived versions and history are visible only to users with module Edit **and** `schedule:write` in the department; others see the published version. Writes use `schedule:write` (APPROVE for publish/archive).
- Section plans (`SubjectLecturePlan`, Academic Operations) can start from a published version (`versionId`); topics are copied and stay independent. Legacy plans keep `versionId = null`.

## Master teaching plan

A version can hold a **teaching plan**: Module → Topic → Subtopic. Modules (name, description) contain topics (name, description, Theory/Practical, learning outcomes, resources); topics contain subtopics, the smallest trackable syllabus unit (name, description, **planned lecture number**, Theory/Practical, optional estimated minutes, reference and expected sessions). There is no topic-level lecture count: the number of planned lectures is the number of distinct planned lecture numbers, and one lecture may hold several subtopics, including from different topics. A subtopic can be assigned to only one lecture, lecture numbers run 1..N without gaps, and a lecture has one type. `saveTeachingPlan` (draft only) replaces the hierarchy and regenerates the flat `LecturePlanVersionTopic` rows (one per planned lecture) in one transaction. Excel (`.xlsx`): `GET /teaching-plan-template`, `POST /{id}/teaching-plan/preview` (parses, nothing saved, returns totals and every issue with its row number), `POST /{id}/teaching-plan/import` (saves a clean tree as a draft). Template columns, one row per subtopic: Module, Topic, Subtopic, Planned Lecture, Lecture Type, Description; repeated Module and Topic values are grouped. Revisions copy the hierarchy; publishing re-checks consistency; the flat topic editor is rejected (409) for versions with a hierarchy. UI: Subject › Lecture Plans (**Import Teaching Plan (Excel)**, **Excel template**, inline editor with expand/collapse, reorder, lecture assignment, preview). Audit: `TEACHING_PLAN_SAVED`, `TEACHING_PLAN_IMPORTED`.

## API (`/api/v1/subjects`)

`GET|POST /`; `GET|PATCH|DELETE /{id}`; `POST /{id}/archive|restore`; `GET /{id}/usage|history`; `GET|POST /{id}/offerings`; `GET|POST /{id}/lecture-plan-versions`; `GET /offerings`; `PATCH|DELETE /offerings/{offeringId}` (PATCH archives); `GET /lecture-plans`; `GET|PATCH|DELETE /lecture-plan-versions/{versionId}`; `POST …/{versionId}/publish|archive`; `GET /duplicates`; `GET|PUT /lecture-plan-versions/{versionId}/teaching-plan`; `GET /teaching-plan-template`; `POST /{id}/teaching-plan/preview|import`. Legacy `POST /api/v1/academics/subjects` is kept and creates a default offering.

## Audit

Target type `SUBJECT`: `SUBJECT_*`, `SUBJECT_OFFERING_*`, `LECTURE_PLAN_VERSION_*`, `TEACHING_PLAN_SAVED`, `TEACHING_PLAN_IMPORTED`. Academic Operations adds `TEACHING_PLAN_SNAPSHOT_CREATED`, `TEACHING_PLAN_SECTION_CUSTOMIZED`, `TEACHING_PROGRESS_RECORDED`, `TEACHING_PROGRESS_CORRECTED`.

## Tests

`tests/unit/navigation-integrity.test.ts` (helpers), `tests/integration/subjects.test.ts` (needs the local DB).

## Deletion

Deleting a subject also deletes its draft versions, topics, offerings and prerequisite links; discarding a draft deletes its topics and its teaching plan modules, topics and subtopics. Both use the impact confirmation (`docs/architecture/cascade-deletion.md`). Usage and published history block the delete.
