# AGENTS.md — Engineering contract for AI coding agents

Read this file fully before any work. Then read the docs for the modules you touch (`docs/modules/*.md`) and the relevant `docs/architecture/*.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## 1. Project identity

**Student 360** is a centralized student information and verification platform for the NIRMAN Staff Hackathon. It keeps **one unified student profile** from admission to graduation. Students and authorized staff contribute data under role-based permissions and verification.

This is a hackathon **MVP**, not an ERP, LMS or placement portal. Zero budget: no paid services.

**Stack** (do not add alternatives): Next.js 16 App Router, React 19, TypeScript strict, Tailwind CSS 4, shadcn/ui + Lucide, Route Handlers + Server Actions, Zod, PostgreSQL (Docker locally, Supabase in production), Prisma 7 (+ Migrate), Better Auth (Prisma adapter), S3-compatible object storage (MinIO locally, Supabase Storage in production; files only), Vitest, Playwright, Vercel + Supabase free tiers.

**In scope:** authentication, role-based access, institutional structure, student management and profiles, academics and marks import, attendance and eligibility, mentoring, events and achievements, verification, basic placement records, recognition, restricted conduct records, dashboard, audit history, basic exports.

**Out of scope (never add silently):** ERP, LMS, course delivery/progress, timetable, hostel, fees, transport, full placement portal, recruiter accounts, job applications, parent portal, predictive AI, native mobile apps, microservices. Also no Redis/Kafka/queues/Kubernetes without a demonstrated need.

## 2. Architecture rules

Modular monolith: one Next.js app, one PostgreSQL DB, one Prisma layer, one Better Auth, one authorization layer, one storage adapter.

Request flow: `UI → Route Handler / Server Action → Authentication → Authorization → Domain Service → Repository/Prisma → PostgreSQL`. Server-rendered reads call the same service layer.

- **Domain ownership:** each `src/modules/<domain>/` owns its records, schemas, service, repository and types. Other modules reference the student by id; they never copy student data.
- **Module layout** (create only files you need): `schemas.ts` (Zod), `service.ts` (business logic + `authorize()`), `repository.ts` (Prisma queries, only when it adds separation), `types.ts`, `index.ts` (public API). Other modules import only from a module's `index.ts`.
- **Route Handlers / Server Actions are thin:** authenticate → parse with Zod → call service → map result. No business logic, no Prisma.
- **Components never access Prisma** or contain business rules.
- **Shared infra** lives in `src/lib/`: `db`, `auth`, `permissions`, `storage`, `validation`, `errors`, `env`, `utils`. External systems are reached via adapters (e.g. `StorageService`).
- Verification and audit are shared infrastructure modules reused by domains — do not reimplement approval or history logic per domain.
- Every student has one institutional identity: internal UUID `id` + unique institutional student ID (separate columns).

## 3. Coding standards

- TypeScript `strict`. No `any`; avoid type assertions (`as`) unless unavoidable and commented.
- Meaningful names; small, composable functions; reusable components.
- Imports: use the `@/` alias (`@/lib/...`, `@/modules/...`); no deep cross-module imports.
- Explicit error handling: throw `AppError` (`@/lib/errors/app-error`) for expected failures; wrap Route Handlers with `handle()` (`@/lib/errors/http`).
- No duplicated business logic. No premature abstractions. Comment only what needs clarification.
- Validate all external input with Zod schemas defined once in the owning module (or `@/lib/validation`) and reused by API and UI.
- Read env only through `@/lib/env` (never `process.env` elsewhere, except `prisma.config.ts` and `prisma/seed.ts`).

## 4. Database standards

- The Prisma schema is the only schema source of truth. `prisma/schema.prisma` holds only `generator` + `datasource`; models live in `prisma/models/<domain>.prisma` (one file per domain with models; no empty placeholders; the schema directory is set in `prisma.config.ts`). Cross-file relations need no imports. **Do not** hand-write SQL migrations or use the Supabase DB client.
- Schema change → edit `prisma/models/*.prisma` → `npm run db:migrate -- --name <what>` → commit the migration. **Never edit an applied migration**; add a new one.
- UUID primary keys for internal entities (`@id @default(uuid()) @db.Uuid`). Maintain foreign keys; add indexes for FKs and filter/sort columns. Preserve history (enrollment, batch, division, semester changes are new rows, not overwrites).
- Use `prisma.$transaction` for related writes. DB access is server-side only. Never expose connection strings. Use generated Prisma types.
- Runtime uses pooled `DATABASE_URL`; Prisma CLI uses `DIRECT_URL` (see `prisma.config.ts`).
- Prisma Client is generated to `src/generated/prisma` (gitignored; regenerated by `npm install` / `npm run db:generate`).
- Add only models the current task genuinely needs.

## 5. Authentication & authorization

- **Better Auth owns authentication** (users, sessions, accounts, verification tables). Do not duplicate or hand-roll sessions, password hashing or user management. Do not change its tables except via Better Auth-supported config.
- **Authorization is separate and central:** `src/lib/permissions` (`can`, `authorize`; role grants in `grants.ts`). Institutional roles live in `UserRole`, not on the Better Auth `User`.
- Validate the session on every protected server operation (`requireActor()` / `getSession()` from `@/lib/auth/session`). **Never trust frontend role checks** — they are UX only.
- Call `authorize(actor, permission, resource)` in the service for every protected operation, including resource-level scope (department, batch, assigned student, self) and sensitive records (conduct, audit). Deny by default.
- Sensitive access (conduct, documents) must be audit-logged.

## 6. Storage standards

- Object storage is for files only, accessed solely through `StorageService` (`@/lib/storage`), implemented once with the S3 API (`@aws-sdk/client-s3`): MinIO locally, Supabase Storage S3 in production, selected only by `STORAGE_*` env vars. Never import the AWS SDK or a provider SDK outside `src/lib/storage`.
- Buckets are private. Validate ownership/permission **before** upload or signing. Validate type and size (`validateFile`). Never expose permanent or unrestricted URLs — only short-lived signed URLs issued after authorization. Generate storage paths server-side; never use client file names.

## 7. Testing standards

Vitest in `tests/unit` and `tests/integration`; Playwright in `tests/e2e` for critical flows. Test business logic, authorization boundaries, DB operations, verification workflows and document access restrictions. Add a regression test for every bug fix. Do not test trivial constants or framework behavior.

## UI and Design System Rules

Reference: `docs/development/design-system.md` and the live `/design-system` page.

1. shadcn/ui is the default component foundation; prefer existing shadcn components and shared components (`src/components/shared`) over new custom ones. Do not introduce another UI library without a clear technical reason.
2. The visual identity is inspired by the modern AWS Console. Do not ship unmodified default shadcn styling; apply the central Student 360 tokens (`src/app/globals.css`).
3. Use semantic design tokens only; never hardcode component colours.
4. Keep spacing, control heights, typography and border radii consistent. Avoid heavily rounded cards, gradients and decorative effects.
5. Never use browser-default dropdowns or date pickers: use shadcn `Select`, `DropdownMenu`, and the `DatePicker` (Calendar + Popover).
6. Use theme-aware `focus-visible` rings; never remove keyboard focus visibility.
7. Every screen must support Light, Dark and System themes (`next-themes`; no second theme system).
8. Every interactive control must perform its advertised action.
9. Preserve accessibility and responsive behaviour.
10. Shape: nearly rectangular with a slight softening, never pill-shaped. Radii come only from `--radius` (0.25rem) in `globals.css`: buttons/inputs/selects/badges `rounded-md` (3px), cards/panels/tables/menus/tooltips `rounded-lg` (4px), dialogs/drawers `rounded-xl` (6px). No `rounded-full` controls or badges, no larger radii.
11. Palette: light follows Dashboard Shell 01 structure with warm-neutral off-white surfaces (hue ~100, near-zero chroma, never beige/yellow); dark is deep warm charcoal (hue ~85, near-zero chroma) modelled on the AWS Console. Do not invent new palettes or hex values; change tokens centrally in `globals.css`. Surface hierarchy: `bg-background` < `bg-sidebar`/`bg-header` < `bg-card` < `bg-elevated`/`bg-popover`; separate with borders, not shadows. Primary buttons are neutral (near-black in light, near-white in dark). Blue/periwinkle (`informational`, `ring`) is only for info, selection, active navigation, links and focus. Semantic colours: `success` green, `warning` amber, `destructive` red, `informational` periwinkle, muted grey for neutral — same hues in both themes. No gradients or glassmorphism.
12. Status: use only `StatusBadge` (`@/components/shared/status-badge`): compact icon + short text on a tinted background, statuses `success|pending|warning|error|info|neutral`. It looks identical in tables, profiles, dashboards and detail panels; never colour-code statuses ad hoc.
13. Feedback has three distinct forms sharing one semantic colour language: temporary toasts (`toast` from `sonner`, one `Toaster` in the root layout: top-right, compact, tinted surface + left strip + icon, top-right dismiss); persistent inline banners (`Alert` variants `info|success|warning|destructive`, 3px left strip, dismissible only when the user can act on it); field/form validation (`FormMessage`, inline icon + red text, no box).
14. Navigation and overlays: `Tabs` are flat AWS-style (short vertical separators, accent underline on the active tab, no tab containers); active sidebar item is tinted with an accent bar. Menus, selects, popovers, date pickers and tooltips share one surface (`bg-popover`/`bg-elevated`, thin border, soft shadow, compact rows, tooltips with an arrow).
15. Data and panels: tables are dense (36px header with column separators, compact rows, subtle dividers, no row cards), long text truncates, selection uses `data-state="selected"`, toolbars carry search/filter/actions above and icon pagination below. Cards are for structural grouping: compact bordered header, `CardContent` body; no decorative icons, gradients or identical stat-card grids.
16. Typography: IBM Plex Sans (`--font-plex-sans`) everywhere and IBM Plex Mono (`--font-plex-mono`, `font-mono`) only for student IDs, technical identifiers and codes; both loaded via `next/font/google` in the root layout. No other font families. Weights: 400 body, 500 navigation/labels/controls, 600 section headings and key values, 700 page titles.
17. The `/design-system` page is the visual reference. Add new shared UI there and review significant UI work in both Light and Dark before finalizing.

## 8. Commands

```
npm run dev | build | start
npm run typecheck | lint | test | test:e2e
npm run db:format | db:validate | db:generate | db:migrate | db:deploy | db:seed | db:studio
npm run infra:up | infra:down | infra:logs | infra:status | infra:app   (infra:reset deletes local data)
```

Before finishing, run `npm run typecheck && npm run lint && npm test` (and `npm run build` for structural changes).

## 9. Agent execution rules

Every agent must:

1. Read this file first, then relevant module/architecture docs.
2. Inspect existing code before modifying it; follow established patterns.
3. Identify impacted modules, database implications and permission implications.
4. For significant changes, explain the approach before editing.
5. Avoid unrelated changes and unnecessary dependencies; never add paid services.
6. Never invent credentials or environment variables. New env vars go into `src/lib/env/index.ts`, `.env.example` and `docs/development/local-setup.md` together.
7. Update relevant documentation with the change.
8. Run relevant checks and tests.
9. Report exactly what changed and what remains incomplete.
10. **Do not commit or push unless explicitly instructed.** No AI co-author trailers or attribution in commits. Follow `docs/development/git-workflow.md`.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
