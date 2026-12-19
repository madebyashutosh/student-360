# Cascade deletion protection

Deleting a record that takes dependent records with it needs an explicit, server-verified confirmation. The engine is `src/lib/deletion`; each owning module declares its dependencies explicitly (no generic recursive deletion).

## Cascade map (what a user action can actually delete)

| Resource (type) | Deleted with it | Blocks the delete (Restrict, reported separately) | Owner |
|---|---|---|---|
| Department (`department`) | Semesters (application-level), alert configuration (DB cascade) | Programs, sections, subjects, offerings, examinations, user profiles, calendars, rooms, attendance thresholds | `institution` |
| Subject (`subject`) | Draft lecture plan versions, their topics, offerings, prerequisite links | Results, allocations, attendance, thresholds, faculty assignments, section plans, lectures, published/archived versions, subjects that require it | `subjects` |
| Draft lecture plan version (`lecture_plan_version`) | Topics, teaching plan modules, topics and subtopics (and any legacy submodules) | Section plans using it, non-draft status | `subjects` |
| Section lecture plan (`lecture_plan`) | Planned sessions, section teaching topics, timetable entries beneath them | Conducted/recorded lecture sessions, teaching progress records | `academic-operations` |
| Planned session (`planned_session`) | Timetable entries | Lecture sessions | `academic-operations` |
| School, program, section, semester | Nothing | Anything that references them | `institution` |

Everything else in the schema is `onDelete: Restrict`; the services refuse such deletes. DB cascades from `User`/`StudentProfile` (results, attendance, ...) and `RolePermission` have no application delete path (users are deactivated), so they are not offered.

## Flow

1. `GET /api/v1/deletion-impact/{type}/{id}` (`?parentId=` plan id for `planned_session`) authorizes like the delete, then returns `{ resource, impact[{resourceType,label,count}], blockers[{label,count}], totalAffectedRecords, requiresAcknowledgement, impactToken }`. Only labels and counts are returned, never record contents.
2. No cascade: simple confirmation, plain `DELETE`. Cascade: `DeleteImpactDialog` requires the checkbox and the exact text `DELETE`.
3. The `DELETE` request sends `{ acknowledged: true, confirmation: "DELETE", impactToken }`. Counts are never accepted from the client.
4. In a Serializable transaction the server locks the parent row (`FOR UPDATE`), recomputes the impact, refuses if any blocker exists, and compares the token (a hash of the affected record ids, so a swapped record changes it even when the count does not).
5. Responses: `409 CONFIRMATION_REQUIRED` (nothing sent), `400` (wrong phrase / not acknowledged), `409 IMPACT_CHANGED` (stale preview, concurrent change or concurrent delete). Both 409s carry `details.preview`; the dialog replaces its preview and resets acknowledgement.
6. Counts deduplicate records reached through several paths. The audit entry stores `cascade` (type → count) and `totalAffectedRecords` in the same transaction; a rolled-back delete leaves no entry and no partial deletion.

## Known limitations

- Edits that replace children (calendar save, grade-band replacement, role-permission reset, timetable draft discard) are not deletions and are not gated.
- Failed attempts are not audited (existing convention: only committed actions).
- Mentoring, events & achievements and placement tables cascade from `StudentProfile` through foreign keys (events themselves are cancelled, never deleted). Recognition and conduct tables (`StudentRecognition`, `ConductCase` and their children) cascade the same way; stored objects are not removed by that cascade, and neither module exposes a deletion target (recognition entries made in error are deleted by an administrator through `DELETE /api/v1/recognition/{id}`, which also removes the files; conduct cases are never deleted through the application).
- Id lists are loaded into memory to count; fine at institutional scale.

`section_plan_subtopic` (academic operations): removing a section plan counts its subtopics; plans or subtopics with non-voided or voided teaching progress are blocked/archived, never silently deleted.
