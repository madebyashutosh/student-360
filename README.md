# Student 360

Centralized student information and verification platform — one unified student profile from admission to graduation. Built for the NIRMAN Staff Hackathon.

**Stack:** Next.js 16 (App Router) · TypeScript · Tailwind 4 · shadcn/ui · Prisma 7 · PostgreSQL (Supabase) · Better Auth · Supabase Storage · Vitest · Playwright.

## Quick start

```bash
npm install
cp .env.example .env      # fill in values; see docs/development/local-setup.md
npm run db:migrate        # apply Prisma migrations (uses DIRECT_URL)
npm run db:seed           # optional: dev administrator
npm run dev
```

Health check: <http://localhost:3000/api/v1/health>

## Scripts

`dev`, `build`, `start`, `typecheck`, `lint`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `db:deploy`, `db:seed`, `db:studio`.

## Documentation

- **AI agents / contributors: start with [AGENTS.md](AGENTS.md).**
- Architecture: [docs/architecture/](docs/architecture/overview.md)
- Product & scope: [docs/product/](docs/product/mvp-scope.md)
- Modules: [docs/modules/](docs/modules/students.md)
- Development: [docs/development/](docs/development/local-setup.md)
- Decisions: [docs/decisions/](docs/decisions/ADR-0001-modular-monolith.md)
