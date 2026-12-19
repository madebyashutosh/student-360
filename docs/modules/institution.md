# Module: Institutional Structure (`src/modules/institution`)

**Purpose:** administrator-managed academic hierarchy — **School → Department → Program → Section**, plus Semesters per department. Academic years are not an entity: they are derived strings (from semester calendars and subject offerings) shown on the Academic Periods tab. **Status:** implemented. Nothing about the institution (names, codes, years, number of semesters or sections) is hard-coded; seed data is demo-only. Decision record: `docs/decisions/ADR-0004-sections-under-programs.md`.

## Terminology: Program, Section, Admission year

| Concept | What it is | Where it lives |
|---|---|---|
| **Program** | The degree: what is studied (B.Tech Computer Science, MBA). Belongs to one department. | `Program` |
| **Section** | A student group within a program, labelled A, B, AA… Shown as "Section A". Carries its admission year and an optional expected graduation year. | `Section` (`programId`, `name`, `admissionYear`, `expectedGraduationYear?`, `status` ACTIVE\|COMPLETED, `isActive`) |
| **Admission year** | An attribute of a Section and of a student. **Not** a separate entity. | `Section.admissionYear`, `StudentProfile.admissionYear` |

There is no Batch, Division or Cohort entity, and users never see those words. A section belongs directly to one program; its department is derived (`section.program.departmentId`; there is no `departmentId` on Section). The database enforces a unique key `(programId, admissionYear, name)` and the Program FK (`Restrict`). Hence **Section A / 2025 ≠ Section A / 2026** in the same program, while the same label may exist in other programs. Where a bare label would be ambiguous the UI adds context: "Section A · CSE 2025".

**Owns** (`prisma/models/institution.prisma`): `Program`, `Section`, `Semester` (unique by number per department). `School` and `Department` live in the existing models.

**How consumers use it**
- Students (`StudentProfile`, `StudentAcademicMapping`) carry an optional `sectionId`; there is no `programId`/`batchId`/`divisionId` on students — the program comes from `section.program`. The student's `admissionYear` must equal the section's `admissionYear` (application-level validation in `resolveAssignment`).
- Subject offerings (`programId?`, `admissionYear?`, `sectionId?`), faculty assignments, lecture plans, lecture sessions and attendance sessions key on `sectionId`. Attendance thresholds use level `PROGRAM` with `programId?` and `admissionYear?` (null year = all years). Examinations have a required `programId` and `admissionYear`.
- All writes go through `resolveAssignment` (`resolve.ts`): the section must be in the student's department and, for new or changed assignments, match the student's admission year. Inactive entities are rejected only when **newly** assigned.
- Dropdowns read `GET /api/v1/structure/tree` (`{schools, departments, programs, sections, semesters}`) and narrow client-side with `narrowStructure`; changing an upstream choice clears downstream ones (`FILTER_DOWNSTREAM`). List filters use `dept`, `program`, `year`, `section`.

**Rules**
- Unique: school code; department code; program code per department; section label per program and admission year; semester number per department. Codes are uppercased. Section labels: letters, digits, space, `.`, `_`, `-` (max 40).
- Archiving is blocked while active children exist (program → active sections; department → active programs); reactivation needs an active parent.
- Hard delete (`MANAGE`) only for unreferenced rows; - Program and admission year of a section are fixed; only the label and the expected graduation year can be edited. Students and mapping rows reference the section by id, so renames need no data rewrite.
- `reassignSection` moves students within their own program and admission year and syncs mapping history.
- Every change is audited (`STRUCTURE_*`, `STUDENTS_SECTION_REASSIGNED`; the audit enum value `STUDENTS_DIVISION_REASSIGNED` is kept so old rows stay readable).

**Permissions:** registry module `institution-structure` (Administration group): VIEW lists, CREATE creates, EDIT updates/archives, MANAGE deletes. Administrator only by default. The tree endpoint is available to any signed-in user but returns inactive entries only to callers with VIEW. Department scope restrictions are unchanged.

**API:** `/api/v1/admin/structure/{schools|departments|programs|sections|semesters}` (GET list with `q`, `schoolId`, `departmentId`, `programId`, `year`, `status`, `page`, `size`; POST — a section is created with `{programId, name, admissionYear, expectedGraduationYear?}`), `…/{kind}/{id}` (PATCH, DELETE), `…/{kind}/{id}/active` (PUT `{isActive}`), `/api/v1/structure/tree`, `/api/v1/students/reassign-section`.
**UI:** `/admin/structure`, tabs Overview (concise summary from `getStructureOverview`: linked figures per level, a short preview of schools and departments with parent, child and student counts, configuration health rules in `overview-calc.ts`, recent activity, quick actions), Relationships (`getStructureHierarchy` feeds a keyboard-navigable School → Department → Program → Section list: only expanded branches render, each parent shows 50 children at a time, search and type/status filters span collapsed branches and show full paths, a details panel shows parent, children and the create/edit/archive/delete actions through the same dialogs as Hierarchy; counts come from the same data as the Overview, and the explorer model in `relationships/explorer-model.ts` is tested on a 16,500-unit hierarchy), Hierarchy (one switcher for schools, departments, programs, sections with search, Program/Admission-year filters, create/edit dialogs, confirmation before archive/delete), Academic Periods (guide to the period model, semester definitions, and the years in use; with no year yet, the empty state's "Create academic year" CTA opens the semester calendar form, where the first calendar for a year creates it), References (`getStructureReferences`, section groups: program, department, students, subjects), History (`listStructureHistory`). The `?kind=` parameter selects the entity on Hierarchy/References.

## Migration and rollback

History: `20261208140058_institution_structure` (introduced the first hierarchy), `20261214070237_universal_subjects` (programs) and `20261214110405_sections_under_programs` (programs required, `GENERAL` program) were intermediate steps; the final model comes from `20261214140000_remove_batch_division` (ADR-0005).

`20261214140000_remove_batch_division`:
1. Archives the old structure in schema `legacy_structure` (`batch`, `division`, `fk_map`, `needs_review`) for audit and rollback.
2. Creates `section`; each old Batch + Division pair becomes one Section with the **division's id** (ids preserved, so foreign keys keep pointing at the same record). The batch's admission year and expected end year move onto the section. A duplicate `(program, year, label)` gets a `-N` suffix and is listed in `needs_review`.
3. Batch-only students get a `General` section. Batches without a program and free-text examination cohorts map to a `GENERAL` program, listed in `needs_review` for admin correction.
4. Repoints students, mappings, attendance, assignments, plans, lecture sessions, offerings (adds `programId`/`admissionYear`/`sectionId`, rebuilds `scopeKey`), examinations (required `programId`/`admissionYear`) and thresholds (`BATCH` → `PROGRAM`).
5. Guards raise an exception if anything is left unmapped. Old columns, the `batch`/`division` tables, the `BatchStatus` enum and `user_profile` batch/division text fields are dropped.

Old audit rows still mention batches/divisions; that is history and is not rewritten.

**Rollback:** `prisma/rollbacks/20261214140000_remove_batch_division.sql`. Run it manually with `psql` against the same database before removing the migration folder, then `DELETE FROM _prisma_migrations WHERE migration_name = '20261214140000_remove_batch_division';`. It restores `batch`/`division` from `legacy_structure`; sections created after the migration get a Division and a Batch per (program, admission year); program-wide thresholds without an admission year are expanded into one `BATCH` row per batch. Review `legacy_structure.needs_review` first and keep the archive schema until the rollback is verified. Back up (`pg_dump`) before deploying. The migration is covered by `tests/integration/migration-sections.test.ts`. Never edit an applied migration.

## Deletion

Only departments cascade (semesters, alert configuration) and need the detailed confirmation; schools, programs, sections and semesters have only restrictive dependants, reported as "cannot delete" reasons. See `docs/architecture/cascade-deletion.md`.
