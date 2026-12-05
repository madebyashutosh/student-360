# API Conventions

Base path: `/api/v1/`. Auth routes live at `/api/auth/*` (Better Auth). Version bumps create `/api/v2/`; avoid breaking v1.

- **Naming:** plural kebab-case nouns: `/students`, `/students/{id}/attendance`. Methods: `GET` read, `POST` create/action, `PATCH` partial update, `DELETE` remove. Ids are UUIDs.
- **Handlers:** `export const GET = handle(async (req) => { ... })` — authenticate, `parse()` with Zod, call service, `ok()`. No business logic.
- **Success:** `{ "data": ..., "meta"?: { page, pageSize, total } }` (201 on create).
- **Errors:** `{ "error": { "code", "message", "details"? } }` with codes `VALIDATION_ERROR 400`, `UNAUTHENTICATED 401`, `FORBIDDEN 403`, `NOT_FOUND 404`, `CONFLICT 409`, `INTERNAL_ERROR 500`. Internal details are never leaked.
- **Pagination:** `?page=1&pageSize=20` (max 100) via `paginationSchema` / `toSkipTake`.
- **Filtering:** explicit query params per resource (`?departmentId=...&status=...`), validated by Zod allow-lists.
- **Sorting:** `?sort=field` or `?sort=-field` (`sortSchema`); map to an allow-list of columns.
- **Validation:** all bodies/queries/params parsed with module Zod schemas.
- **AuthN/AuthZ:** every route (except `/health`) calls `requireActor()`, then the service calls `authorize()`.

Existing: `GET /api/v1/health`.
