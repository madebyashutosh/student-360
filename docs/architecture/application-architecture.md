# Application Architecture

## Module convention

```
src/modules/<domain>/
  schemas.ts      Zod schemas (reused by API + UI)
  service.ts      business logic; calls authorize(); owns transactions
  repository.ts   Prisma queries (only when it adds real separation)
  types.ts
  index.ts        public API — the only import surface for other modules
```

Create files only when needed. Implemented since the restructuring: subjects, references. Planned domains: auth, users, institution, students, academics, attendance, mentoring, events, achievements, placements, recognition, conduct, verification, audit, documents, reports (see [modules](../modules/students.md)).

## Rules

- Services take an `Actor` (from `requireActor()`) and call `authorize(actor, permission, resource)`.
- Services throw `AppError`; Route Handlers are wrapped with `handle()`.
- Cross-module calls go through the other module's `index.ts`. Avoid cycles: `verification`, `audit`, `documents` are leaf infrastructure that domains depend on, not vice versa.
- Server Actions are used for UI-driven mutations and follow the same flow (authenticate → parse → service).
- Server components read via services, never Prisma directly.

## Example Route Handler

```ts
export const POST = handle(async (req: Request) => {
  const actor = await requireActor();
  const input = parse(createStudentSchema, await req.json());
  return ok(await studentService.create(actor, input), { status: 201 });
});
```

## Frontend

Tailwind 4 + shadcn/ui (`components.json`, `src/components/ui`). Add components with the shadcn CLI; styling, tokens and theming are documented in `docs/development/design-system.md`. App shell: `src/components/layout/app-shell.tsx`. Route groups: `(auth)` for sign-in, `(dashboard)` for protected pages (layout validates session server-side).
