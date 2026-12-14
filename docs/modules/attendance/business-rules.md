# Business rules

Implemented in `calc.ts`, `sessions.ts`, `config.ts`, `summary.ts` and `import.ts`.

## Percentage

`percentage = attended ÷ conducted × 100`, rounded **half up to two decimals** with integer arithmetic. It is derived on read and cannot be edited.

## Status counting

| Status | Attended | Conducted |
|---|---|---|
| Present | yes | yes |
| Late | yes | yes |
| Absent | no | yes |
| Excused | no | yes |

There is no condonation workflow; excusing does not remove a session from the total (policy decision pending, see README).

## Session counting

A session counts as conducted only when its status is SUBMITTED, and only for students who have a record in it. OPEN sessions and drafts are ignored. A semester total sums attended and conducted over all subjects of the semester.

## Zero sessions

With `conducted = 0` the percentage is `null` and the eligibility is NOT_EVALUATED (reason `NO_SESSIONS`). It is never "below threshold".

## Eligibility

`ELIGIBLE` when `attended × 100 ≥ threshold × conducted` (exact comparison on counts, not on the rounded value, so exactly at the threshold is eligible). Otherwise `BELOW_THRESHOLD`. No applicable threshold gives NOT_EVALUATED (reason `NO_THRESHOLD`). Semester status uses the overall percentage against the most specific non-subject threshold.

## Threshold precedence and changes

Most specific wins: SUBJECT > PROGRAM (optionally one admission year) > DEPARTMENT > INSTITUTION. Only rows with `effectiveFrom ≤ asOf < effectiveTo` (or open) apply. Saving a changed value closes the open row for the same scope and creates a new one in a transaction; saving an identical value is rejected. Institution scope needs an unrestricted writer. Eligibility always uses the thresholds in force now (`asOf = now`); `resolveThreshold` takes an `asOf` so past decisions can be explained from the dated rows plus the audit log. Eligibility results are not snapshotted.

## Duplicate prevention

- One session per `(subjectId, sectionId, sessionDate, slot)`; creating again returns the existing one.
- One record per `(sessionId, studentId)`.
- Imports never overwrite an existing session.

## Session rules

Section is required. Subject, section and semester must agree (same department, semester matches the subject, active). The date may not be later than now + 24 h. Roster = active students of the section allocated the subject for the semester. Submit needs every roster student marked and at least one student.

## Corrections

Only SUBMITTED sessions. One `AttendanceCorrection` row (from, to, reason ≥ 5 chars, user, time) plus an audit entry, in a transaction. The original record is updated to the new status; the old value lives in the correction history.

## Import validation

See [import-guide.md](import-guide.md). A session is imported only if every rostered student has exactly one valid row and no other row of that session is invalid. Commit repeats validation and writes in one transaction.
