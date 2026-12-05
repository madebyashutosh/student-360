# Testing Strategy

- **Unit (Vitest, `tests/unit`)**: pure logic — permissions, validation, calculations (SGPA/CGPA, attendance eligibility).
- **Integration (Vitest, `tests/integration`)**: services against a real Postgres (a throwaway Supabase/local DB with `DATABASE_URL` pointing to it); cover DB operations, verification transitions, authorization boundaries, document access.
- **E2E (Playwright, `tests/e2e`)**: critical flows only (sign-in, student profile view, verification, access denial).
- Every bug fix adds a regression test. Authorization tests must include a denied case for each protected operation.

Run: `npm test`, `npm run test:e2e`.
