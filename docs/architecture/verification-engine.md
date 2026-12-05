# Verification Engine (planned)

A reusable approval workflow shared by domains (achievements, marks corrections, placements, profile changes).

- `VerificationRequest`: target (type + id), submitter, status (`PENDING | APPROVED | REJECTED | CORRECTION_REQUESTED`), assigned verifier role/scope.
- `VerificationEvent`: append-only history (actor, from→to status, comment, timestamp).
- Domains submit via `verification` module's `index.ts`; they do not implement their own approval state.
- Permissions: `<domain>:verify` grants in `lib/permissions/grants.ts`; a user may not verify their own submission.
- Every transition writes an audit entry and runs in a transaction with the status change.
