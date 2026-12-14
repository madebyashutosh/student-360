# Module: Institutional Structure (`src/modules/institution`)

**Purpose:** administrator-managed academic hierarchy — Schools → Departments → Programs (optional) → Batches → Divisions, plus Semesters per department. Academic years are not an entity: they are derived strings (from semester calendars and subject offerings) shown on the Academic Periods tab. **Status:** implemented. Nothing about the institution (names, codes, years, number of semesters or divisions) is hard-coded; seed data is demo-only.

**Owns** (`prisma/models/institution.prisma`): `Program` (per department, unique code, `Batch.programId` optional and not backfilled), `Batch` (per department), `Division` (per batch), `Semester` (per department, unique by number). `School` and `Department` live in the existing models and gained `description`, `isActive`, `updatedAt`. Department codes stay globally unique.

**How consumers use it**
- Students, subjects, examinations and mapping history keep their text/number labels (`batch`, `division`, `semester`) as snapshots **and** now carry `batchId`/`divisionId` FKs (students, mapping rows) and `batchId` (examinations). Labels keep history readable if an entity is later renamed or deactivated.
- All writes go through `resolveAssignment` / `findBatch` / `assertSemesterConfigured` (`resolve.ts`): unknown values are rejected, names are matched case-insensitively and canonicalised, a division needs its batch, a batch/semester needs its department.
- Inactive entities are rejected only when **newly** assigned; values unchanged from the existing record stay valid, so editing an unrelated field never fails.
- Dropdowns read `GET /api/v1/structure/tree` (or `getStructureTree` server-side) and narrow client-side with `narrowStructure` (`shared.ts`); changing an upstream choice clears incompatible downstream ones (`FILTER_DOWNSTREAM`, `PlacementSelects`). Bulk imports (students, users, marks) validate against the same configuration.

**Rules**
- Unique: school code; department code; batch name per department; division name per batch; semester number per department. Codes are uppercased.
- Deactivation is blocked while active children exist; reactivation needs an active parent; new children need an active parent.
- Hard delete (`MANAGE`) only for unreferenced rows; otherwise 409 telling the user to deactivate.
- Renaming a batch/division updates the label on students, examinations and **open** mapping rows only; closed history is untouched.
- `reassignDivision` moves students within their batch's divisions and syncs mapping history.
- Every change is audited (`STRUCTURE_*`, `STUDENTS_DIVISION_REASSIGNED`).

**Permissions:** registry module `institution-structure` (Administration group): VIEW lists, CREATE creates, EDIT updates/activates, MANAGE deletes. Administrator only by default; the permission matrix can change that. The tree endpoint is available to any signed-in user but returns inactive entries only to callers with VIEW.

**API:** `/api/v1/admin/structure/{schools|departments|programs|batches|divisions|semesters}` (GET list with `q`, `schoolId`, `departmentId`, `batchId`, `status`, `page`, `size`; POST), `…/{kind}/{id}` (PATCH, DELETE), `…/{kind}/{id}/active` (PUT `{isActive}`), `/api/v1/structure/tree`, `/api/v1/students/reassign-division`.
**UI:** `/admin/structure`, tabs Overview, Hierarchy (one switcher for schools, departments, programs, batches, divisions with search, parent/status filters, create/edit dialogs, confirmation before deactivate/delete), Academic Periods, Relationships (expandable tree linking to References), References (`getStructureReferences`), History (`listStructureHistory`, `STRUCTURE` audit target). The `?kind=` parameter selects the entity on Hierarchy/References.

## Migration and rollback

`20261208140058_institution_structure` is additive:
1. Creates `batch`, `division`, `semester`, enum `BatchStatus`, nullable FK columns and the new `school`/`department` columns (with defaults).
2. Backfills batches, divisions and semesters (1..highest in use, per department) from values already stored on students, mapping rows, examinations and subjects, then links `batchId`/`divisionId`. Existing schools and departments are reused — none are created. Rows that cannot be matched keep `NULL` FKs and their text labels, so nothing becomes invalid. Re-running the inserts is safe (`ON CONFLICT DO NOTHING`).

Take a backup (`pg_dump`) before deploying to a real database. To roll back (after redeploying the previous app version) drop, in order: the FKs and columns `student_profile.batchId/divisionId`, `student_academic_mapping.batchId/divisionId`, `examination.batchId`; tables `division`, `semester`, `batch`; type `BatchStatus`; optionally `school`/`department` `description`, `isActive`, `updatedAt`. Text labels were never removed, so older code keeps working. Never edit the applied migration; ship a new one.

## Programs migration (`20261214070237_universal_subjects`)

Adds `program` and a nullable `batch.programId`. Nothing is backfilled and no existing batch changes; programs are optional. See `docs/decisions/ADR-0002-universal-subjects-and-ia.md`.
