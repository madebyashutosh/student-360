# Changelog

## Unreleased

- Repository foundation: Next.js, Prisma + Better Auth schema, permissions, StorageService, env validation, error handling, Vitest/Playwright, documentation.
- Multi-file Prisma schema (`prisma/models/*.prisma`).
- Docker Compose local infrastructure (PostgreSQL, MinIO, bucket provisioning) and production Dockerfile (Next.js standalone output).
- `StorageService` now uses the S3 API (replaces `@supabase/supabase-js`); env vars `SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY` replaced by `STORAGE_*`.
- Design system: AWS-inspired semantic tokens, Light/Dark/System themes (`next-themes`), shadcn components, app shell, restyled sign-in, `/design-system` preview page.
- Access management: shared `/login`, forgot/reset password, role-based redirects, protected pages/APIs, `/admin/users` (TanStack Table v9), module registry + role permission matrix, admin overview, audit logs; migration `access_management`.
- Help Center (`/help`): role guides, module guides, getting started, FAQ, glossary, permission-aware search, live "My access" and admin role/permission comparison read from the access registry; contextual help on `/access-denied`. No schema change.
