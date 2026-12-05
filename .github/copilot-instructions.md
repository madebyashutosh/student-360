# Copilot instructions

Follow [AGENTS.md](../AGENTS.md) at the repository root — it is the single engineering contract. Key points: modular monolith under `src/modules`, thin Route Handlers, business logic in services, Prisma only server-side, centralized `authorize()` on every protected operation, files only via `StorageService`, no paid services, never commit/push unless asked.
