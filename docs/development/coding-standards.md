# Coding Standards

See AGENTS.md §3 for the binding rules. Summary:

- TypeScript strict; no `any`; minimize `as`.
- `@/` imports; cross-module imports via `index.ts` only.
- Files: kebab-case; components PascalCase exports; Zod schemas `xxxSchema`; services `xxxService`.
- Small functions, early returns, explicit errors (`AppError`), no swallowed exceptions.
- No business logic in components or Route Handlers; no Prisma outside services/repositories.
- Reuse before adding; no speculative abstractions or dependencies.
- Comments only where intent is non-obvious.
