# Platform-wide References standard

A **References** view answers "what is this record connected to?" from real data, never from static links.

## Building blocks

- Resolvers: `src/modules/references/service.ts`. `getUserReferences`, `getStudentReferences`, `getSubjectReferences`, `getVersionReferences`, `getStructureReferences(kind, id)`, `getRoleReferences`, `getModuleReferences`, `getPermissionReferences`, `getCatalogueReferences`. Each returns `EntityReferenceSet { entity, groups[] }` (`types.ts`).
- A group has a label, total `count`, up to a few `items` (label, sublabel, `href`, status badge, `unavailable`), an `emptyText` and an optional `viewAllHref`.
- UI: `EntityReferences` (`src/components/shared/entity-references.tsx`), which reuses the bordered-card visual of the original Help References area. Do not copy it into modules; build a resolver instead.
- API: `GET /api/v1/references/{type}/{id}` with `?kind=` (structure) or `?action=` (permission). Types: `user`, `student`, `subject`, `version`, `structure`, `role`, `module`, `permission`.

## Rules

1. Every resolver authorizes first: module permission, plus record scope (e.g. `getStudentProfile` for students). A group the viewer may not open is omitted or shown without links; counts never reveal records the viewer cannot see.
2. Links go to detail pages the viewer can open (`href` omitted otherwise). Archived, inactive or deleted records are shown as `unavailable` and not linked as current.
3. No sensitive records (conduct, documents, marks values) appear in lists; only identifying labels and counts.
4. Groups are contextual: users show roles and assignments; students show structure placement, allocations, academic and attendance links; subjects show offerings, departments/programs, lecture plans and usage; structure entities show parents, children and related subjects/students; roles show users, permissions and modules; permissions show roles and the module.

## Coverage

Implemented: user (list and detail), student profile (`?tab=references`), subject (tab and detail), lecture plan version, institutional structure (school, department, program, section — a section's references show its program, department, admission year, students, subject offerings, lecture plans, attendance sessions and faculty assignments by `sectionId`; a program's references list its sections), role, module, permission.
The Academic Records (`/academics`) and Attendance (`/attendance`) landing pages render `EntityReferences` from `getAreaReferences(actor, area)` (`GET /api/v1/references/area/{academics|attendance}`): subjects with results/sessions, departments in the viewer's scope, and related modules. Only counts and labels are returned, department scope follows the viewer's `academics:read` / `attendance:read` grants (students and out-of-scope viewers see empty groups), and links appear only for modules the viewer can open.

Not implemented: mentoring, events and placements, which have no data.
