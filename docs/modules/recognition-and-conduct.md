# Modules: Recognition & Conduct (`src/modules/recognition`, `src/modules/conduct`)

**Recognition** — positive badges and appreciation. Owns Badge, BadgeAward. Permissions: `recognition:read|write`.

**Conduct** — confidential incident reports, student responses, reviews, final decisions. Owns Incident, StudentResponse, Review, Decision.
Rules: **restricted** — only Administrator and HoD/Dean (department) via `conduct:read|write`; students, faculty, mentors have no access by default; every read and write is audit-logged; never included in general profile aggregation or exports.
API: `/api/v1/recognition/*`, `/api/v1/conduct/*`.
**Depends on:** students, audit (conduct also verification for decisions). **Status:** not implemented.
