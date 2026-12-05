# ADR-0001: Modular monolith

**Status:** Accepted

**Context:** Hackathon MVP, zero budget, many AI agents working in parallel, several related domains sharing one student identity.

**Decision:** One Next.js application with domain modules (`src/modules/*`), one PostgreSQL database accessed through Prisma, Better Auth for authentication, a central permission layer, and Supabase Storage behind an adapter. Supabase is managed Postgres + storage only (no Supabase Auth, no Supabase DB client, no SQL migrations outside Prisma).

**Consequences:** Simple deploy on Vercel + Supabase free tiers; clear ownership boundaries enable parallel work; no distributed-systems overhead. Cost: module boundaries rely on convention and review (documented in AGENTS.md). Extraction to services is not planned.
