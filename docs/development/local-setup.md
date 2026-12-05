# Local Setup

Requirements: Node 22+, npm, a free Supabase project.

## 1. Supabase

1. Create a project. Under **Connect**, copy the pooled (transaction, port 6543) and direct/session (port 5432) connection strings.
2. **Storage:** create private buckets `student-documents`, `achievement-certificates`, `placement-documents`, `institutional-documents`.
3. **Project Settings → API:** copy the project URL and the `service_role` key (server-only; never expose it).

## 2. Environment

```bash
cp .env.example .env
openssl rand -base64 32   # → BETTER_AUTH_SECRET
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Pooled Postgres URL (runtime) |
| `DIRECT_URL` | Direct URL (Prisma CLI migrations) |
| `BETTER_AUTH_SECRET` | ≥32-char secret |
| `BETTER_AUTH_URL` | App base URL (`http://localhost:3000`) |
| `NEXT_PUBLIC_APP_URL` | Public app URL |
| `SUPABASE_URL` | Supabase project URL (storage) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only storage key |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | Optional dev seed |

Variables are validated in `src/lib/env/index.ts` on first server-side use.

## 3. Run

```bash
npm install            # also runs prisma generate
npm run db:migrate -- --name init   # first time: creates the initial migration
npm run db:seed
npm run dev
```

Vercel: set the same variables in project settings; run `npm run db:deploy` against `DIRECT_URL` for migrations.

## Checks

`npm run typecheck && npm run lint && npm test && npm run build`. E2E: `npx playwright install chromium` once, then `npm run test:e2e`.
