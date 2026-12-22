# Local Setup

```
Local:       Next.js (host, npm run dev) → Docker PostgreSQL + MinIO
Production:  Next.js (Vercel)            → Supabase PostgreSQL + Supabase Storage
```

Application code and domain logic are identical in both; only environment variables differ. No Supabase project is needed locally.

## Prerequisites

- Node 22+ and npm.
- **Docker** with Compose v2 (Docker Desktop or Docker Engine) running.
- Free host ports: `54320` (PostgreSQL), `9100` (MinIO API), `9101` (MinIO console). Change them in `.env` if taken (also update `DATABASE_URL`/`DIRECT_URL`/`STORAGE_ENDPOINT`).

## First run

```bash
npm install                 # also runs prisma generate
cp .env.example .env        # local defaults work as-is, except:
#   BETTER_AUTH_SECRET  → openssl rand -base64 32
#   SEED_ADMIN_PASSWORD → any password (optional, for the seed)
npm run infra:up            # starts PostgreSQL + MinIO, waits for health, provisions buckets
npm run db:migrate          # applies migrations to local PostgreSQL
npm run db:seed             # optional: administrator from SEED_ADMIN_*
npm run db:seed:demo        # optional: full demo dataset, see docs/demo-environment.md
npm run dev                 # http://localhost:3000, health: /api/v1/health
```

## Local infrastructure (`compose.yaml`)

| Service | Purpose | Host port |
|---|---|---|
| `postgres` | PostgreSQL 17, volume `postgres-data`, `pg_isready` health check | `POSTGRES_PORT` (54320) |
| `minio` | S3-compatible storage, volume `minio-data`, health check | API `MINIO_API_PORT` (9100), console `MINIO_CONSOLE_PORT` (9101) |
| `minio-init` | One-shot, idempotent: creates the four private buckets and the app's storage user, then exits | – |
| `app` (profile `app`) | Optional production-style container of the app | `APP_PORT` (3000) |

| Task | Command |
|---|---|
| Start | `npm run infra:up` |
| Stop (data kept) | `npm run infra:down` |
| Logs | `npm run infra:logs` |
| Health/status | `npm run infra:status` |
| Re-provision buckets | `docker compose run --rm minio-init` (safe to repeat) |
| **Delete all local data** (DB + files) | `npm run infra:reset` (destructive, intentional only) |
| Run the app in Docker | `npm run infra:app` (build + start; run migrations separately from the host) |

Data persists in named volumes across `infra:down`/`infra:up` and restarts.

**PostgreSQL:** `postgresql://<POSTGRES_USER>:<POSTGRES_PASSWORD>@localhost:54320/<POSTGRES_DB>` — both `DATABASE_URL` and `DIRECT_URL` point here (no pooler locally).

**MinIO console:** <http://localhost:9101>, sign in with `MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD` (defaults `minio-root` / `local-root-password`). The app itself uses a separate user (`STORAGE_ACCESS_KEY` / `STORAGE_SECRET_KEY`). These are throwaway local credentials.

## Prisma workflow

Schema layout: see [database architecture](../architecture/database-architecture.md) (`prisma/schema.prisma` + `prisma/models/*.prisma`).

```bash
npm run db:format      # format all schema files
npm run db:validate
npm run db:generate    # Prisma Client → src/generated/prisma
npm run db:migrate -- --name <change>   # create + apply a dev migration (DIRECT_URL)
npm run db:seed
```

Never edit applied migrations. Never run migrations against Supabase from a dev machine unless deliberately deploying (`npm run db:deploy`).

## Environment variables

Defined and validated in `src/lib/env/index.ts`; documented with local and production values in `.env.example`: `DATABASE_URL`, `DIRECT_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`, optional `STORAGE_PUBLIC_ENDPOINT`, optional `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD`, optional `DEMO_SEED_PASSWORD` (the shared demo-account password used by the login walkthrough and the profile menu's *Switch demo user*), optional `RESEND_API_KEY`/`RESEND_FROM_EMAIL`/`RESEND_FROM_NAME`/`EMAIL_LOG_LINKS` (see Email below). Compose-only: `POSTGRES_*`, `MINIO_*`, `APP_PORT`.

## Tests

```bash
npm run typecheck && npm run lint && npm test && npm run build
npx playwright install chromium   # once
npm run test:e2e                  # starts/reuses `npm run dev` on :3000
```

Playwright specs sign in as the seeded demo accounts (faculty `faculty@example.edu`, student `student@example.edu`). Seed them first with `SEED_DEMO_USERS=true SEED_DEMO_PASSWORD=password123 npm run db:seed` and run the specs with `E2E_DEMO_PASSWORD=password123`.

`tests/integration/storage.test.ts` runs against MinIO when `STORAGE_ENDPOINT` is set (needs `infra:up`), otherwise skips.

## Production (Vercel + Supabase)

1. Supabase: copy the pooled (6543) and direct/session (5432) connection strings.
2. Storage: create the four private buckets; under **Storage → S3 Connection** enable S3 access and generate keys. Endpoint: `https://<project-ref>.storage.supabase.co/storage/v1/s3`; region: the project's region.
3. In Vercel set the production values shown (commented) in `.env.example`: `DATABASE_URL` (pooled), `STORAGE_*`, `BETTER_AUTH_*`, `NEXT_PUBLIC_APP_URL`. Do not set `POSTGRES_*`/`MINIO_*`.
4. Run migrations deliberately with `DIRECT_URL` set to the direct string: `npm run db:deploy`.

**Switching storage:** change only `STORAGE_ENDPOINT`, `STORAGE_REGION`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY` (and ensure the four buckets exist). Objects are not migrated between providers automatically.

## Docker image

`Dockerfile` is multi-stage (npm ci → build with Next standalone output → non-root `node server.js`). It copies no `.env` files and does **not** run migrations. Pass configuration at runtime (as the compose `app` service does). `output: "standalone"` in `next.config.ts` does not affect `npm run dev`.

## Troubleshooting

- **`address already in use` / port allocated:** another service uses the port; change `POSTGRES_PORT`, `MINIO_API_PORT`, `MINIO_CONSOLE_PORT` or `APP_PORT` in `.env` and keep the URLs in sync.
- **`Invalid environment variables` on startup:** compare `.env` with `.env.example`; `BETTER_AUTH_SECRET` must be ≥32 chars.
- **Prisma cannot connect (`P1001`):** run `npm run infra:status`; the `postgres` service must be `healthy`; URLs must use `localhost:54320`.
- **`pull access denied for minio/minio`:** upstream MinIO images were removed; use the images pinned in `compose.yaml`.
- **Storage `AccessDenied`/`InvalidAccessKeyId`:** re-run `docker compose run --rm minio-init` so the app user matches `STORAGE_ACCESS_KEY`/`STORAGE_SECRET_KEY`.
- **Changed `POSTGRES_PASSWORD` has no effect:** it is applied only on first volume init; use `npm run infra:reset` (deletes data) or alter the role manually.
- **Signed URLs unreachable from the browser:** `STORAGE_ENDPOINT` must be browser-reachable, or set `STORAGE_PUBLIC_ENDPOINT`.

## Demo accounts and email links

Set `SEED_ADMIN_*` for the administrator. For one demo user per role set `SEED_DEMO_USERS=true` and `SEED_DEMO_PASSWORD`, then `npm run db:seed` (`student|faculty|mentor|exam|events|placement|hod@example.edu`). The demo `exam` user is assigned to department `CSE` (Examination Staff only act within their department); existing databases need the user's department set manually. The seed also creates a default `10-POINT` grading scheme and, for demo users only, a demo program, Section `A` (admission year = last calendar year) and semesters 1–8 for `CSE`. These are local conveniences; real institutions configure their structure at `/admin/structure` (Institutional Structure).

## Email (Resend)

Invitation and password-reset emails are sent through [Resend](https://resend.com) (`src/lib/email`, HTML + plain-text templates in `src/lib/email/templates.ts`).

1. Create a Resend account and an API key (Dashboard → API Keys; sending access is enough).
2. **Verify a sending domain** (Dashboard → Domains): add the DNS records Resend shows (SPF/DKIM) and wait until it is verified. Until then Resend only accepts its test sender `onboarding@resend.dev` and delivers to your own account address; an unverified `RESEND_FROM_EMAIL` is rejected by the provider. Check your account's current limits in the Resend dashboard.
3. Set `RESEND_API_KEY`, `RESEND_FROM_EMAIL` (an address on the verified domain) and `RESEND_FROM_NAME` in `.env` (Vercel project settings in production). These are server-only.
4. Test: sign in as an administrator, open **Users**, and invite a user (or use *Resend invitation* / *Send password reset*), or use *Forgot password* on `/login` with an active account's address. Check the recipient inbox and the Resend dashboard's Emails log.

Behaviour: password-reset emails are sent in the background so the response never depends on delivery or on whether the account exists. Provider errors are logged by name and status only; message bodies, links and tokens are never logged. With no configuration, development logs a notice and skips sending; production logs an error and reports the email as not delivered. For local work without Resend, set `EMAIL_LOG_LINKS=true` to print invitation/reset links in the server console (ignored in production).
