# Verification (common governance layer)

Section 4.8 is a thin layer over what the modules already do, not a second workflow engine. Each module keeps its own
stored status, history table and review screen; `src/modules/verification` gives them a shared vocabulary, a
cross-module dashboard and a normalized history reader.

## Which records are verified

| Record | Verification | Why |
|---|---|---|
| Achievement (student-submitted or staff-created) | `VerificationStatus` + `AchievementVerificationEvent` + `AchievementRevision` | Student claims need institutional review |
| Placement record | `PlacementVerificationStatus` + `PlacementRecordEvent` | Outcome is separate from verification |
| Event participation | none (staff-recorded, `APPROVED` on entry) | Official on entry |
| Recognition | none; `ACTIVE`/`WITHDRAWN` is business status | Issued by authorised staff |
| Marks, attendance, students, mentoring | none; provenance + audit | Staff-owned records |
| Conduct | none here; own confidential case workflow | Never in the general dashboard |

## Common states

`PENDING`, `VERIFIED`, `REJECTED`, `CORRECTION_REQUESTED` (`modules/verification/shared.ts`). Achievement
`PENDING_VERIFICATION` and `UNDER_REVIEW` map to Pending (under review is a stage of pending) and `APPROVED` to Verified.
Placements already use these names. Rejection and correction need a reason (module `reviewSchema`).

## Rules (already enforced by the modules, preserved)

- Decisions need the module's **APPROVE** action *and* a `*:verify` scope grant reaching the student.
- Status changes are `updateMany` conditional on the status that was read; a concurrent decision gets 409.
- Every decision writes its history row and an audit entry in one transaction; edits after a correction return the
  record to Pending (`RESUBMITTED` / `EDITED`) and earlier decisions stay.
- **Self-verification** is per module (`SELF_VERIFICATION_POLICY`): achievements — a creator/last editor cannot decide;
  placements — Placement Staff record offers as verified (they are the verifying authority) and the decision is audited.

## Dashboard and history

- `GET /api/v1/verification` / `/verification`: counts from the source tables (one record, one module, one count),
  module and department breakdowns, paginated records, recent activity. Scope = the module's own review scope
  (module APPROVE + verify grant + `studentWhere`). Filters: module, department, batch (admission year), status, source,
  submission date. It links to the module screens and never duplicates their forms.
- `GET /api/v1/verification/{events|placements}/{id}/history`: normalizes the module history reader (authorization and
  placement-package confidentiality are the owning module's).
- `GET /api/v1/governance` / `/verification/authorities` (Access Control VIEW): read-only who-can-verify matrix and the
  fixed safeguards. Authority is changed on the Access Control page.
