# Module: Mentoring & Support (`src/modules/mentoring`)

**Purpose:** mentor assignments, mentoring sessions and observations, support interventions, follow-ups and their history.
**Owns:** `MentorAssignment`, `MentoringSession`, `Intervention`, `InterventionEvent`, `FollowUp`, `MentoringRevision` (`prisma/models/mentoring.prisma`).
**Depends on:** students (by id), users, access, audit. **Status:** implemented.

## Rules

- A student has **one active mentor**. `MentorAssignment.activeStudentId` (unique; equals the student id while active, null once ended) enforces this in the database. Reassignment ends the old row and creates a new one in one transaction; rows are never deleted.
- `Actor.assignedStudentIds` is derived from active `MentorAssignment` rows on every call (`withMentoringScope`). A mentor loses access to a student the moment the assignment ends.
- History is append-only: session and intervention edits first write a `MentoringRevision`; every status change writes an `InterventionEvent`; follow-ups are completed or cancelled, never removed.
- Follow-ups are the single place dates live. A session's "next follow-up date" and an intervention's "expected follow-up" create a linked `FollowUp`.
- "Needs attention" = an overdue pending follow-up, or an open high-priority intervention. "Overdue" = pending and due before today.
- Closed interventions are final. Resolving or closing needs resolution notes and cancels the intervention's pending follow-ups.

## Permissions

Module action (Access Control) **and** scope grant (`src/lib/permissions/grants.ts`) must both pass.

| Role | Grants | Module actions (default preset) |
| --- | --- | --- |
| Administrator | read, write, assign, confidential; all students | all |
| Mentor | read, write, confidential; **assigned students only** | View, Create, Edit |
| HoD / Dean | read, own department; no writes. Confidential notes only if the role also holds the module's **Manage** action | View |
| Faculty | `mentoring:refer`, own department: raise an intervention referral and see the referrals they raised. No access to records, sessions, follow-ups or other interventions | View, Create (grant in Access Control; existing databases are not re-seeded) |
| Student and others | none | none |

Assigning mentors needs the `mentoring:assign` grant (Administrator) and the module's **Manage** action.

## Confidential notes

Sessions and interventions have a separate `confidentialNotes` field. The service returns it only when `canSeeConfidential` passes (grant `mentoring:confidential` over the student; a department-scoped grant also needs module **Manage**). List endpoints, dashboards, the timeline, search and the profile summary never include it; it appears only in single-record detail views, which are audit-logged (`MENTORING_CONFIDENTIAL_VIEWED`). Audit entries store field names and ids, never note text. Revisions strip it for uncleared viewers. Writing it needs the same clearance. No student export or profile payload includes mentoring data.

## API (`/api/v1`)

| Endpoint | Purpose |
| --- | --- |
| `GET/POST mentoring/assignments` | List (`view=active\|history\|unassigned`) / assign or reassign (`reassign: true` plus a reason moves a student who has another mentor) |
| `POST mentoring/assignments/end` | End assignments with a reason |
| `GET mentoring/students` | Mentor-wise student list with indicators |
| `GET mentoring/dashboard`, `GET mentoring/options` | Metrics (department and batch breakdown), selectable values |
| `GET/POST mentoring/sessions`, `GET/PATCH mentoring/sessions/{id}`, `GET …/revisions` | Sessions |
| `GET/POST mentoring/interventions`, `GET/PATCH …/{id}`, `POST …/{id}/status`, `GET …/{id}/revisions` | Interventions |
| `GET/POST mentoring/follow-ups`, `POST …/{id}/complete`, `POST …/{id}/cancel` | Follow-ups |
| `GET students/{id}/mentoring` | Profile summary for one student |

## Pages

`/mentoring` (overview), `/mentoring/my-students`, `/mentoring/assignments`, `/mentoring/records[/id]`, `/mentoring/interventions[/id]`, `/mentoring/follow-ups`, and the **Mentoring** tab on the student profile.

## Audit actions

`MENTOR_ASSIGNED`, `MENTOR_REASSIGNED`, `MENTOR_UNASSIGNED`, `MENTORING_SESSION_CREATED/UPDATED`, `MENTORING_INTERVENTION_CREATED/UPDATED/STATUS_CHANGED`, `MENTORING_FOLLOWUP_CREATED/COMPLETED/CANCELLED`, `MENTORING_CONFIDENTIAL_VIEWED` (target type `MENTORING`, target id = student).
