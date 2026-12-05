# Student 360

Centralized student information and verification platform — one unified student profile from admission to graduation. Built for the NIRMAN Staff Hackathon.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind 4 · shadcn/ui · Prisma 7 · PostgreSQL · Better Auth · S3-compatible storage (Docker PostgreSQL + MinIO locally; Supabase PostgreSQL + Storage in production) · Vitest · Playwright.

## Quick start

```bash
npm install
cp .env.example .env      # set BETTER_AUTH_SECRET (and SEED_ADMIN_PASSWORD); see docs/development/local-setup.md
npm run infra:up          # Docker: PostgreSQL + MinIO + private buckets (requires Docker)
npm run db:migrate        # apply Prisma migrations
npm run db:seed           # optional: dev administrator
npm run dev
```

Health check: <http://localhost:3000/api/v1/health>

## Scripts

`dev`, `build`, `start`, `typecheck`, `lint`, `test`, `test:e2e`, `db:format`, `db:validate`, `db:generate`, `db:migrate`, `db:deploy`, `db:seed`, `db:studio`, `infra:up`, `infra:down`, `infra:logs`, `infra:status`, `infra:app`, `infra:reset`.

## Documentation

- **AI agents / contributors: start with [AGENTS.md](AGENTS.md).**
- Architecture: [docs/architecture/](docs/architecture/overview.md)
- Product & scope: [docs/product/](docs/product/mvp-scope.md)
- Modules: [docs/modules/](docs/modules/students.md)
- Development: [docs/development/](docs/development/local-setup.md)
- Decisions: [docs/decisions/](docs/decisions/ADR-0001-modular-monolith.md)
