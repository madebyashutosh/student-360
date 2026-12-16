# Audit and Governance (planned)

`audit` module records: record creation, modification, verification decisions, and **sensitive access** (conduct records, document downloads).

- `AuditLog`: id (UUID), actorUserId, action, entityType, entityId, metadata/diff (JSON), createdAt. Append-only; no update/delete API.
- Written by services inside the same transaction as the change.
- Read access: `audit:read` (Administrator all; HoD department).
- Never log secrets or full sensitive content; log identifiers and changed fields.

## Cascade deletions

Deletes that remove dependants write one audit entry in the delete transaction with `changes.cascade` (resource type → count) and `changes.totalAffectedRecords`; no record contents. See `cascade-deletion.md`.

## Teaching plan actions

`TEACHING_PLAN_SAVED`, `TEACHING_PLAN_IMPORTED` (subjects), `TEACHING_PLAN_SNAPSHOT_CREATED`, `TEACHING_PLAN_SECTION_CUSTOMIZED`, `TEACHING_PROGRESS_RECORDED` (lists the subtopics taught and whether each was complete), `TEACHING_PROGRESS_CORRECTED` (academic operations; the correction stores the reason and the voided record). Version publish/archive/delete reuse `LECTURE_PLAN_VERSION_*`. Registry: `src/modules/audit/shared.ts`.
