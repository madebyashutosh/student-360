# Modules: Governance (`verification`, `audit`, `documents`, `reports`)

- **verification** — reusable approval workflow ([design](../architecture/verification-engine.md)).
- **audit** — append-only history incl. sensitive access ([design](../architecture/audit-and-governance.md)).
- **documents** — metadata table over `StorageService` ([design](../architecture/file-storage.md)); authorizes before signing URLs.
- **reports** — permission-aware dashboard and basic CSV exports; reads through other modules' services so permissions apply; excludes conduct data.

These are leaf infrastructure: domains depend on them, never the reverse. **Status:** not implemented. Also pending: `users` (provisioning + role assignment UI) and `auth` module wrappers.
