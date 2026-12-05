# Audit and Governance (planned)

`audit` module records: record creation, modification, verification decisions, and **sensitive access** (conduct records, document downloads).

- `AuditLog`: id (UUID), actorUserId, action, entityType, entityId, metadata/diff (JSON), createdAt. Append-only; no update/delete API.
- Written by services inside the same transaction as the change.
- Read access: `audit:read` (Administrator all; HoD/Dean department).
- Never log secrets or full sensitive content; log identifiers and changed fields.
