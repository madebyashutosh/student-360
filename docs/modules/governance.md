# Modules: Governance (`verification`, `audit`, `documents`, `reports`)

- **verification** — implemented (`src/modules/verification`, module key `verification`, `/verification`): common
  verification vocabulary, cross-module dashboard, normalized history, student-profile governance panel, read-only
  authorities view. Module screens keep their own review forms ([design](../architecture/verification-engine.md)).
- **audit** — implemented: append-only history incl. sensitive access, filterable viewer ([design](../architecture/audit-and-governance.md)).
- **documents** — metadata tables live in each module over `StorageService` ([design](../architecture/file-storage.md)); each module authorizes before signing URLs.
- **reports** — not implemented as a separate module; modules expose permission-aware overviews that exclude conduct data.

These are leaf infrastructure: domains depend on them, never the reverse (the verification module reads the events and
placements services; they do not import it).

## Permissions

Two keys always apply: the module permission (Access Control matrix, stored `RolePermission`) and the role's scope grant
in `src/lib/permissions/grants.ts`. The *Verification Centre* module (VIEW) is seeded for Administrator, HoD / Dean,
Faculty, Events Coordinator and Placement Staff; it shows only modules the viewer can verify (module APPROVE +
`achievement:verify` / `placement:verify`). Registry sync adds new modules with preset rows and never overwrites
existing administrator choices.

## Decisions required from the institution

- Whether Placement Staff may verify records they created (currently yes, audited) or a second reviewer is required.
- Whether HoD / Dean should read the audit log for their department (module is off for them by default).
- Whether Faculty should keep the Events *Approve* preset.
