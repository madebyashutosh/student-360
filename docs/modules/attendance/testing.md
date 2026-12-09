# Testing

```
npx vitest run tests/unit/attendance-calc.test.ts
npx vitest run tests/integration/attendance.test.ts   # needs DATABASE_URL and STORAGE_ENDPOINT (local DB)
npm run typecheck && npm run lint && npm test && npm run build
```

## Unit (`tests/unit/attendance-calc.test.ts`)

Percentage and half-up rounding, zero conducted sessions, which statuses count as attended, eligibility exactly at / just below threshold and exact (unrounded) comparison, threshold precedence, level exclusion, effective-date history, Zod schemas for thresholds and corrections.

Help links (including attendance anchors) are validated by `tests/unit/help-catalog.test.ts`.

## Integration (`tests/integration/attendance.test.ts`, real local DB, self-cleaning with a unique tag)

Duplicate session prevention; faculty assignment enforcement; open sessions not counted; incomplete roster refused; submitted counts and EXCUSED/LATE handling; zero-session students not below threshold; threshold history and current evaluation; faculty cannot configure thresholds; correction history without overwrite; students see only themselves; other departments' HoD denied; import creates whole sessions, reports duplicates and incomplete sessions, and enforces faculty assignments.

## Not covered by automated tests

Browser UI flows (Light/Dark, responsive layout), XLSX templates, CSV export contents and the dashboard cap of 3,000 rows. Check them manually when changing those areas.

## Edge cases to keep in mind

Exactly-at-threshold, rounding at .005, threshold changed mid-semester, student moved division after marking (existing records are kept on the roster), inactive batch/division, future dates.
