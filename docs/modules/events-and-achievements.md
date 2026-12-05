# Modules: Events & Achievements (`src/modules/events`, `src/modules/achievements`)

**Purpose:** events, participation, achievements and certificates with verification. **Owns:** Event, Participation, Achievement.
**Rules:** students submit achievements; verifiers approve via the `verification` module; certificates are stored via `documents`/`StorageService`.
**Permissions:** `event:manage`, `achievement:read|submit|verify`.
**API:** `/api/v1/events`, `/api/v1/achievements`.
**Depends on:** students, verification, documents, audit. **Status:** not implemented.
