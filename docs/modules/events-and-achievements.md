# Module: Events & Achievements (`src/modules/events`)

**Purpose:** institutional events, student participation, student-submitted and staff-created achievements, certificates and supporting documents, with a verification workflow and full history.
**Owns:** `Event`, `EventParticipation`, `Achievement`, `AchievementRevision`, `AchievementVerificationEvent`, `EventDocument` (`prisma/models/events.prisma`).
**Depends on:** students (by id), mentoring (shared scope helpers and `withMentoringScope`), access, audit, `StorageService`. **Status:** implemented.

## Rules

- **Event status is derived**, never stored: `CANCELLED` if `cancelledAt` is set, otherwise `UPCOMING` / `ONGOING` / `COMPLETED` from the dates (`eventStatus`). Events with participation are cancelled, not deleted.
- **One participation row per student per event** (`@@unique([eventId, studentId])`). Adding participants takes many students in one request; students already recorded are reported, not duplicated. A request that includes a student outside the actor's scope fails as a whole.
- **Participation is staff-entered and verified on entry** (`verificationStatus` defaults to `APPROVED`). Students only read their own.
- **Achievement states:** `PENDING_VERIFICATION → UNDER_REVIEW → APPROVED | REJECTED | CORRECTION_REQUESTED`. `decide()` and `afterEdit()` in `shared.ts` are the only place transitions are defined.
  - Only records awaiting review can be decided. Reject and request-correction need remarks.
  - A reviewer cannot decide on a record they **created or last edited** (`isOwnRecord`); the status change is a conditional update on the status that was read, so two reviewers cannot both decide.
  - **Approved records are never changed silently.** Editing one, or adding/removing a document, reopens it (`REOPENED`, status back to pending, previous version kept as an `AchievementRevision`). Editing a correction-requested record resubmits it. Records under review or rejected cannot be edited; a rejected record is final and the student submits a new one.
  - Staff-created records are approved on creation only when the creator also holds verification rights (module **Approve** + `achievement:verify` over the student); otherwise they wait for another reviewer. They are marked `source = STAFF`.
- **History is append-only:** every status change writes an `AchievementVerificationEvent` (actor, action, from/to status, remarks, time); every edit writes an `AchievementRevision`; documents are retired (`removedAt`), not deleted.
- **Visibility:** unverified records are visible only to the owning student, their creator, and staff whose write or verify grant reaches the student (and who hold the matching module action). Everyone else with read access (mentors, department readers) sees approved records only. Records a viewer may not see answer `404`.
- **Profile and exports show approved records only.** Staff who may verify or record also get the pending count and a status filter.
- Academic years run July–June and are written `2025-26` (`academicYearOf`, `academicYearRange`).

## Permissions

Module action (Access Control) **and** scope grant (`src/lib/permissions/grants.ts`) must both pass.

| Role | Grants | Default module actions |
| --- | --- | --- |
| Administrator | `event:manage`, `achievement:read/write/verify`; all | all |
| Events Coordinator | same as Administrator for events and achievements; all students | all |
| Faculty | `achievement:read/write/verify`; own department. No event management | View, Create, Approve (revoke Approve in Access Control to make faculty record-only) |
| HoD / Dean | `achievement:read/verify`; own department. No write | View, Approve |
| Mentor | `achievement:read`; assigned students. No write, no verify | View |
| Student | `achievement:read/submit`; self only | View, Create |

Module action mapping: **View** browse; **Create** submit (students) or record (staff); **Edit** edit staff records, events, participation and documents; **Approve** verify; **Delete** remove participation. Defaults apply to new installs and "Reset to preset"; existing databases keep the permissions stored in Access Control, so enable Faculty → Approve and Mentor → View there if wanted.

## API (`/api/v1`)

| Endpoint | Purpose |
| --- | --- |
| `GET/POST events`, `GET/PATCH events/{id}`, `POST events/{id}/cancel`, `GET events/search` | Events |
| `GET/POST participation`, `GET/PATCH/DELETE participation/{id}` | Participation (POST takes `studentIds[]`) |
| `GET/POST achievements` | List / create (students submit for themselves; staff pass `studentId`) |
| `GET/PATCH achievements/{id}`, `GET …/history`, `POST …/resubmit` | Record, verification history and revisions, resubmit after correction |
| `POST achievements/{id}/review` | `{ decision: START_REVIEW\|APPROVE\|REJECT\|REQUEST_CORRECTION, remarks }` |
| `GET achievements/queue` | `view=open` (awaiting review) or `view=decided` (previous decisions) |
| `GET achievements/dashboard`, `GET achievements/options` | Dashboard metrics, filter values |
| `POST events/{id}/documents`, `POST participation/{id}/documents`, `POST achievements/{id}/documents` | Multipart upload (`file`, `kind`) |
| `GET/DELETE event-documents/{id}` | Authorized redirect to a short-lived signed URL / retire a document |
| `GET students/{id}/events` | Profile summary and timeline (filters: `academicYear`, `category`, `eventCategory`, `level`, `status`) |

## Documents

Private buckets only: achievement and participation files in `achievement-certificates` (`achievements/<studentId>/<documentId>.<ext>`, `participations/…`), event files in `institutional-documents` (`events/<eventId>/…`). Keys are generated server-side. Uploads are authorized first, then checked for declared type (PDF/JPEG/PNG), size (5 MB) **and file signature**; at most 10 active files per record; client file names are sanitised and used for display only. Files are never served directly: `GET event-documents/{id}` re-authorizes on every request (achievement documents follow the achievement's visibility rules) and redirects to a 60-second signed URL. Access by anyone other than the owning student is audit-logged (`EVENT_DOCUMENT_VIEWED`). Documents cannot be changed while a record is under review or after rejection.

## Pages

Staff: `/events` (dashboard), `/events/list[/id]`, `/events/participation`, `/events/achievements[/id]`, `/events/queue`, and the **Events & Achievements** tab on the student profile. Students: `/events/my-achievements`, `/events/submit`, `/events/my-participation` (plus the shared detail pages).

## Audit actions (target type `EVENTS`)

`EVENT_CREATED/UPDATED/CANCELLED`, `PARTICIPATION_ADDED/UPDATED/REMOVED`, `ACHIEVEMENT_SUBMITTED/CREATED/UPDATED/RESUBMITTED/REVIEW_STARTED/APPROVED/REJECTED/CORRECTION_REQUESTED`, `EVENT_DOCUMENT_UPLOADED/REMOVED/VIEWED`.

## Limitations

- Dashboard aggregates are computed on request (grouped queries); fine for a campus-scale dataset, cache if it grows.
- Team members are free-text names, not links to student records.
- Participation records are not student-submitted and have no review step of their own.
- Event photographs are ordinary documents; there is no gallery.
- No bulk export yet (profile data is export-ready: approved records only).
