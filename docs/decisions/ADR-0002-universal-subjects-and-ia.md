# ADR-0002: Universal subjects, lecture plan versions and information architecture

Status: accepted (implemented). Audit: [restructuring-audit](../product/restructuring-audit.md).

## Context

Subjects were per-department rows with one semester, lecture plans were per-division copies (historical; now per section), Academic Ops/Structure/Users/Modules/Roles were separate destinations, and "References" was only a help-link footer.

## Decisions

1. **Universal subjects.** `Subject` stays the single identity row; applicability moves to `SubjectOffering`. `Subject.departmentId`/`semester` are kept as the home department and typical semester so attendance, allocation and marks keep working. New codes are globally unique (case/punctuation-insensitive, enforced in the service); the legacy `(departmentId, code)` constraint is kept. Existing duplicates are **reported, never merged**.
2. **Offerings.** Unique per subject by `scopeKey`; the migration creates one offering per existing subject (home department + semester).
3. **Lecture plan versions** belong to the subject: one draft and one published per subject (partial unique indexes), immutable once published, publishing archives the previous version in the same transaction. Section plans copy a published version's topics and stay independent; legacy plans keep `versionId = null`.
4. **Programs** were introduced as an optional level between department and the then-existing batch level; superseded by ADR-0004/ADR-0005 (programs are required and sections sit directly under them; Batch no longer exists).
5. **Academic years** remain derived strings; no new entity.
6. **Roles** remain a fixed enum. Access Control unifies the matrix, module registry, roles list and assignments, but does not create roles.
7. **Navigation**: module `module-management` was renamed Access Control (`/admin/access`); `/admin/modules`, `/admin/roles` redirect and stay mapped (`LEGACY_ROUTES`). Existing role permissions are untouched because module keys did not change; `subject-management` is a new module with presets for the roles that need it.
8. **References** are a shared resolver + component, authorized per entity (`references-standard.md`).

## Migration (`20261214070237_universal_subjects`) and risks

Additive only: new enums, `program`, `subject_offering`, `subject_prerequisite`, `lecture_plan_version(_topic)`, a nullable `batch.programId` (historical; the batch table was later removed by ADR-0005) and `subject_lecture_plan.versionId`, new `subject` columns with defaults, partial unique indexes, and an `INSERT … SELECT` backfill of one offering per subject. No columns or rows are dropped or rewritten. Back up before deploying; roll back by redeploying the previous app and dropping the new objects (older code ignores them). Risks: (a) duplicate subjects remain until an administrator resolves them manually; (b) attendance import/config still use `subject.semester`, and the attendance department check means a subject offered in another department cannot be used for attendance there; (c) legacy plans have no version link; (d) bookmarked old routes redirect but tab state is not preserved.

## Not done

Splitting Academic Operations into the proposed five groupings with new Results/SGPA/Backlog/Reports pages (existing modules were mapped instead); References blocks on Academic Records and Attendance landing pages; mentoring/events/placement references (no data); custom roles; academic-year entity; moving attendance onto offerings.
