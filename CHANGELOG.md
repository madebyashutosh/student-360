# Changelog

## Unreleased

- Repository foundation: Next.js, Prisma + Better Auth schema, permissions, StorageService, env validation, error handling, Vitest/Playwright, documentation.
- Multi-file Prisma schema (`prisma/models/*.prisma`).
- Docker Compose local infrastructure (PostgreSQL, MinIO, bucket provisioning) and production Dockerfile (Next.js standalone output).
- `StorageService` now uses the S3 API (replaces `@supabase/supabase-js`); env vars `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` replaced by `STORAGE_*`.
- Design system: AWS-inspired semantic tokens, Light/Dark/System themes (`next-themes`), shadcn components, app shell, restyled sign-in, `/design-system` preview page.
- Access management: shared `/login`, forgot/reset password, role-based redirects, protected pages/APIs, `/admin/users` (TanStack Table v9), module registry + role permission matrix, admin overview, audit logs; migration `access_management`.
- Help Center (`/help`): role guides, module guides, getting started, FAQ, glossary, permission-aware search, live "My access" and admin role/permission comparison read from the access registry; contextual help on `/access-denied`. No schema change.
- Academic Records module: grading schemes, subjects and allocation, examinations, Excel/CSV marks import (stage → validate → commit as drafts), publication, SGPA/CGPA, backlogs, trends, student Academics tab; migration `academic_records`. `.xls` is not supported.
- Dynamic institutional structure: administrator-managed schools, departments, batches, divisions and semesters (`/admin/structure`, `/api/v1/admin/structure/*`, `/api/v1/structure/tree`); students, subjects, allocation, examinations and bulk imports validate against it with dependent dropdowns; division reassignment; deactivation instead of deletion for referenced rows; migration `institution_structure` (additive, backfills from existing data). Seed demo batch/division/semesters are local-dev only.
- Resend email integration (invitation + password reset; HTML/text templates, background reset delivery, no tokens in logs); env `RESEND_*`, `EMAIL_LOG_LINKS`.
- Fixes: login eye-button sizing, tab-list scrollbar, glossary duplicate-key error (breadcrumbs). Audit logs: server-side pagination with stable ordering, sort and loading/error states.
- Help Center: absolute copy/open links (`NEXT_PUBLIC_APP_URL`), scroll-spy table of contents, screenshot placeholders (`public/help/screenshots/`; set `src` + `alt` on a `screenshot` entry in `src/modules/help/content`).
- Academic Operations module: Academic Coordinator role, lecture plans, semester calendar, preview-then-publish timetable engine, reschedule/cancel/extra classes with replanning, completion tracking, progress and pace alerts, audit; permissions `schedule:*`; migration `academic_operations`. See `docs/modules/academic-operations.md`.
- Cascade deletion protection: server-calculated impact preview (`GET /api/v1/deletion-impact/{type}/{id}`), reusable `DeleteImpactDialog`, acknowledgement + typed `DELETE`, stale/concurrent-safe Serializable deletes, cascade counts in audit; covers departments, subjects, draft versions, lecture plans and planned sessions. No schema change. See `docs/architecture/cascade-deletion.md`.
- Events & Achievements module: institutional events (derived status), bulk participation, student-submitted and staff-created achievements, certificate uploads (private storage, signature-checked, signed-URL access), verification workflow with append-only history and re-verification of edited approved records, verification queue, student profile tab, dashboard; `achievement:write` grant; migration `events_achievements`. See `docs/modules/events-and-achievements.md`.
