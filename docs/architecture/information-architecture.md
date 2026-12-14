# Information Architecture and Navigation

The sidebar is generated from the module registry (`src/modules/access/registry.ts`); a user sees only modules they may open. Section pages use contextual tabs (`SectionTabs`, `src/components/shared/section-tabs.tsx`) instead of deeper menus.

## Sidebar

| Group | Entries (route) |
|---|---|
| Academic Operations | **1. Academic Calendar** (`/academic-operations/calendar`), **2. Subject Management** (`/subjects`), **3. Lecture Planning** (`/academic-operations`), **4. Academic Records** (`/academics`), **5. Attendance** (`/attendance`) — in that order (`sortOrder` in the registry) |
| Administration | User Management (`/admin/users`), Institutional Structure (`/admin/structure`), Access Control (`/admin/access`) |

The sidebar group is *Academic Operations*; the former "Academic Operations" module entry is now **Lecture Planning** (its URLs are unchanged; page titles and breadcrumbs say Lecture Planning). The calendar has its own page identity with tabs *Terms & important dates* and *Academic years & semesters* (the latter opens Institutional Structure › Academic Periods when the viewer may see it). Replaced: **Academic Ops** → Lecture Planning; **Users** → User Management; **Structure** → Institutional Structure; **Modules & Permissions** and **Roles** → one **Access Control**. `/admin/modules` and `/admin/roles` still resolve (they redirect to `/admin/access?tab=permissions|roles` and map to the same module via `LEGACY_ROUTES`), so bookmarks and permissions keep working.

## Page conventions

- Header: `PageHeader` with breadcrumbs and a help link. Tabs: `SectionTabs`, selected by route or `?tab=`.
- Each module distinguishes Overview, main records, configuration, **References** and **History** where the module has them.
- Filters live in the URL (`UrlFilters`), so views are linkable. Lists use `Pager`; history uses `HistoryPanel` (over `AuditList`).
- Destructive actions show usage first (subjects) or a confirmation dialog.

## Module tabs

| Module | Tabs |
|---|---|
| Subject Management | Overview, Subject Catalogue, Subject Offerings, Lecture Plans, References, History (History needs Edit). Subject detail: Overview, Offerings, Lecture Plans (versions), References, History. |
| Institutional Structure | Overview, Hierarchy (schools, departments, programs, sections), Academic Periods (semesters, academic years), Relationships, References, History |
| User Management | Overview, Students, All Users, Assignments, References, History. User detail adds a References section. |
| Access Control | Overview, Roles, Permissions, Modules, Role Assignments, References, History |
| Lecture Planning | Overview, Section plans, Timetable, My lectures, Schedule management, Extra classes, Progress, Alerts, Plan versions (links to Subject Management › Lecture Plans), Alerts, Change history (role-dependent). Reusable lecture plan versions live in Subject Management; "Section plans" are the per-section copies. |
| Academic Records | Overview, Marks, Examinations & results, Grading & allocations (subject create/edit moved to Subject Management) |

## Not implemented (deferred)

No Results, SGPA/CGPA, Backlogs, Reports or Draft/Published Plans pages were created. SGPA, CGPA, backlogs and pass rates already exist as derived content on the Academic Records dashboard (`/academics`) and the Examinations & results tab; attendance reports and eligibility already exist under `/attendance`; draft/published plans are filters of Subject Management › Lecture Plans. Duplicating them would only add duplicate destinations. Mentoring, events and placements have no data models, so student References do not include them. See ADR-0003 for the custom-role and academic-year decisions.

## Structure terminology

- **Program** = the degree (what is studied).
- **Section** = a student group within a program, shown as "Section A"; it carries its admission year and an optional expected graduation year.
- **Admission year** is an attribute of a Section and of a student, not a separate entity. There is no Batch, Division or Cohort entity, and users never see those words. Where a label is ambiguous the UI adds context: "Section A · CSE 2025". List filters are Department, Program, Year, Section (`dept`, `program`, `year`, `section`). See `docs/modules/institution.md` and ADR-0005.
