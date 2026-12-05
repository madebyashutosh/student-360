# Module: Placements (`src/modules/placements`)

**Purpose:** basic placement outcomes and the placed-students list. **Owns:** PlacementRecord.
**Out of scope:** recruiter accounts, job postings/applications, full portal.
**Permissions:** `placement:read|write` (Placement Staff, Administrator; student reads own).
**API:** `/api/v1/placements`, `/api/v1/students/{id}/placements`.
**Depends on:** students, verification, documents, audit. **Status:** not implemented.
