# Testing Strategy

- **Unit (Vitest, `tests/unit`)**: pure logic — permissions, validation, calculations (SGPA/CGPA, attendance eligibility).
- **Integration (Vitest, `tests/integration`)**: services against a real Postgres (the local Docker PostgreSQL/MinIO from `npm run infra:up`; the storage test skips when `STORAGE_ENDPOINT` is unset); cover DB operations, verification transitions, authorization boundaries, document access.
- **E2E (Playwright, `tests/e2e`)**: critical flows only (sign-in, student profile view, verification, access denial).
- Every bug fix adds a regression test. Authorization tests must include a denied case for each protected operation.

Run: `npm test`, `npm run test:e2e`.
