# Architecture Overview

Student 360 is a **modular monolith**: one Next.js app, one PostgreSQL database (Docker locally, Supabase in production), one Prisma layer, one Better Auth, one central authorization layer, one storage adapter.

```
UI → Route Handler / Server Action → Authentication → Authorization → Domain Service → Repository/Prisma → PostgreSQL
```

Central principle: every student has **one institutional identity**. Modules own their records and reference the student by id; the profile aggregates them without duplication.

## Layers

| Layer | Location | Responsibility |
|---|---|---|
| Pages/components | `src/app`, `src/components` | Rendering, no business logic, no Prisma |
| API / actions | `src/app/api/v1`, server actions | Thin: auth → Zod parse → service → response |
| Domain modules | `src/modules/<domain>` | Business rules, authorization calls, queries |
| Shared infra | `src/lib/*` | env, db, auth, permissions, storage, errors, validation |

## Shared infrastructure

- `lib/env` — Zod-validated env, lazy (build-safe), server-only.
- `lib/db/prisma.ts` — lazy singleton Prisma Client using the pg driver adapter.
- `lib/auth` — Better Auth config (`auth.ts`), browser client (`client.ts`), server session/actor (`session.ts`).
- `lib/permissions` — pure `can()` / `authorize()` with a role-grant table.
- `lib/storage` — `StorageService` port + one S3-compatible implementation (MinIO locally, Supabase Storage S3 in production).
- `lib/errors` — `AppError`, `handle()`, `ok()`, `parse()`.
- `lib/validation` — shared Zod pieces (pagination, uuid).

## Product structure

Academic subjects are universal (`src/modules/subjects`), applied to academic contexts through offerings, with versioned lecture plans. Navigation and the platform-wide References standard are described in [information architecture](information-architecture.md) and [references standard](references-standard.md). Cross-module relationship views live in `src/modules/references`, which reads other domains and authorizes through them.

Decisions: [ADR-0002](../decisions/ADR-0002-universal-subjects-and-ia.md), [ADR-0001](../decisions/ADR-0001-modular-monolith.md). See also [application architecture](application-architecture.md).
