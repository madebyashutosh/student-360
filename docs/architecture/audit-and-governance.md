# Audit and Governance

`audit` module records record creation, modification, verification decisions, permission/role changes, and **sensitive
access** (conduct, confidential mentoring notes, guardian contacts, document views, and the audit log itself).

- `AuditLog` (`prisma/models/audit.prisma`): actor id + label snapshot, `action`, `targetType` (the module), `targetId`
  (record reference), `summary`, non-secret `changes` JSON, `createdAt`. Indexed by time, actor, target, action and
  (module, time). **Append-only:** the module exports only `recordAudit` and read functions; no update/delete API exists.
- Written by services inside the same transaction as the change (`recordAudit(tx, …)`); `stripSecrets` removes keys
  that look like passwords, tokens, secrets, hashes or credentials. Never log secrets or confidential content (conduct
  entries carry ids and states only, never allegation text, names or rationale).
- **Reading** (`GET /api/v1/admin/audit-logs`, `/admin/audit-logs`) needs the *Audit Logs* module VIEW **and** an
  `audit:read` grant. Administrator sees everything; a department-scoped viewer (HoD, when the module is enabled for the
  role) sees only actions by users of their own departments, never account/role/module administration, conduct or audit
  entries, and no `changes` details. Every read writes an `AUDIT_LOG_VIEWED` entry (filter *names* only, not values).
- Filters (server-side, paginated, stable `(createdAt, id)` order): date range, actor (id or email), module, action,
  record reference, text search.

## Provenance

`RecordSource` (`governance.prisma`): `OFFICIAL_STAFF`, `STUDENT_SUBMISSION`, `BULK_IMPORT`, `INSTITUTIONAL_INTEGRATION`,
`SYSTEM_GENERATED`. Set only by services, never from request bodies (schemas strip it).

| Record | Source | Creator / updater |
|---|---|---|
| StudentProfile | `source` column (staff entry or `BULK_IMPORT`) | `createdById`, `updatedById` |
| SubjectResult | `source` (`BULK_IMPORT` for marks imports; backfilled from `importId`) | `createdById`, `updatedById` |
| AttendanceSession | `source` (`BULK_IMPORT` for imports) | `createdById` |
| PlacementRecord, StudentRecognition, EventParticipation | `source` (staff) | existing `createdById`/`updatedById` |
| Achievement | existing `source` STUDENT/STAFF ↔ `STUDENT_SUBMISSION`/`OFFICIAL_STAFF` | existing columns |

`INSTITUTIONAL_INTEGRATION` and `SYSTEM_GENERATED` are reserved: nothing produces them yet.

## Cascade deletions

Deletes that remove dependants write one audit entry in the delete transaction with `changes.cascade` (resource type → count) and `changes.totalAffectedRecords`; no record contents. See `cascade-deletion.md`.

## Teaching plan actions

`TEACHING_PLAN_SAVED`, `TEACHING_PLAN_IMPORTED` (subjects), `TEACHING_PLAN_SNAPSHOT_CREATED`, `TEACHING_PLAN_SECTION_CUSTOMIZED`, `TEACHING_PROGRESS_RECORDED` (lists the subtopics taught and whether each was complete), `TEACHING_PROGRESS_CORRECTED` (academic operations; the correction stores the reason and the voided record). Version publish/archive/delete reuse `LECTURE_PLAN_VERSION_*`. Registry: `src/modules/audit/shared.ts`.
