# Module: Students (`src/modules/students`, plus `institution`)

**Purpose:** central student identity and profile aggregation. **Owns:** Student, Guardian, Enrollment history; (`institution` owns Institution/School/Department/Program/Section/Semester/Subject).
**Key rules:** UUID `id` + unique institutional student ID; enrollment changes append history rows; `Student.userId` links to the Better Auth user.
**Permissions:** `student:read` (self / assigned / department / all), `student:write` (Administrator).
**API:** `/api/v1/students`, `/api/v1/students/{id}`, `/api/v1/students/{id}/profile` (aggregates other modules via their `index.ts`).
**Depends on:** institution, audit. **Depended on by:** every other domain.
**Status:** not implemented.

## Bulk import (Excel)

Students → **Bulk add** and User Management → Users → **Bulk add** import `.xlsx` files (max 1000 rows / 4 MB) via `src/lib/import` (exceljs; only `workbook.ts` imports it). Flow: download template (`GET …/import/template`: Data sheet with frozen header, examples, dropdowns, Instructions sheet) → upload → preview (`POST …/import`, `mode=preview`) → confirm → commit in chunks of 20 rows (`mode=commit`, `rows=[…]`) → summary + downloadable CSV error report.

- Endpoints: `/api/v1/students/import`, `/api/v1/admin/users/import` (users cannot be given the Student role; use the Students import).
- The server re-parses and re-validates the whole file on every request and creates rows through `createStudent` / `createUser`, so schemas, `authorize()`, department scope, audit and invitations are never bypassed.
- Each row is its own transaction: valid rows are created, invalid rows are never skipped silently (reported with reasons). Existing records (email, student/user ID, admission number) are rejected, never updated; duplicates inside the file are flagged.

## Program, Section and admission year

A student is placed in a **Section** (`sectionId`); the **program** is derived from the section (`section.program`) and the section's `admissionYear` must match the student's own `admissionYear` (application-level validation). The create/edit form picks Department → Program → Section (only sections of that program and year are offered). The directory filters are School, Department, Program, Admission year, Section and Semester (URL params `school, dept, program, year, section, semester`) and the table shows Program and Section; the profile shows "Section A · 2025". Invalid cross-program or assignments with a mismatched admission year are rejected (400) on create, edit, import and `POST /api/v1/students/reassign-section`. Admission and expected graduation years are never dropped; historical mapping rows keep the section they were recorded with. Bulk import columns: Department, Program, Section, Semester. See `docs/modules/institution.md`.

## Student 360 dossier (`/students/:id`, Overview tab)

The Overview is a single ordered record, composed in `src/components/students/overview/` and `highlights/`: identity header, achievements and recognition (only when any exist), academic profile (CGPA, trend, semester and subject results), attendance (overall, per semester and subject, required level), mentoring summary, events, placement, institutional journey, and a collapsed "Complete record" (personal, guardian, emergency, admission, account, verification). The other tabs remain the detailed module views.

No endpoints or tables were added. Every chapter reads through its module's service via request-cached loaders (`overview/loaders.ts`), so module access and student scope apply as on that module's tab; a chapter for a module the viewer cannot open is absent.

- **Recognition is optional:** with no verified achievements or active recognitions the chapter does not render at all, with no empty state and no indicator. Verified achievements and institution-issued recognition are labelled separately.
- **Privacy:** no mentoring notes or intervention descriptions (counts only), no placement compensation, no conduct data. Staff with a conduct grant get a text link to the register under "Related records".
- **Not in the data model:** address, placement applications and internships, resolved-intervention counts on the profile view, graduation date, programme length. They are not shown or estimated.
- **Journey:** dated verified records only (admission, published results, achievements, recognitions, participation, mentor assignment, verified placement offers by year).

### Profile tabs

Seven tabs, consolidated from eleven: **Overview**, **Personal & Family** (personal, guardian, emergency), **Academics** (academic records and attendance, charts first), **Mentoring & Support**, **Engagement & Achievements** (events, achievements, recognition), **Career & Placement**, **More** (admission, account, governance, references, activity timeline). A tab appears only if the viewer can open at least one of its modules. The previous ids (`contacts`, `attendance`, `events`, `recognition`, `references`, `timeline`) still resolve to the tab that now holds them (`overview/profile-tabs.ts`), so existing links and filter URLs keep working. Mentoring stays separate because of its confidentiality rules and write actions. Motion is limited to a one-time chart/bar entry, a count-up that plays once per browser session, and a short tab fade; all of it is disabled under reduced motion.

### Academics tab (academic record)

The Academics tab is a single report-card layout (`overview/academic-report.tsx`): CGPA-led summary, a semester transcript (newest first, latest emphasised, each semester expands to its subject results), one SGPA/CGPA progression chart (shown from three semesters), and collapsed sections for backlogs, staff-only unpublished results, subject allocation and programme history. Attendance is a short summary linking to `/attendance/students/:id` (full history and corrections stay there). Data and permissions come from the existing academics and attendance services; a missing SGPA is never treated as zero (`transcript-data.ts`).

## Profile PDF (`src/modules/profile-report`)

`GET /api/v1/students/{id}/profile-pdf` (button "Download Profile PDF" on the profile). `getProfileReport` gathers data through each owning module (`getStudentProfile`, academics, attendance, events, recognition, placements), so each applies its own authorization and scope; whoever can open the profile can download it, and a section the viewer may not read is left out. `renderProfilePdf` is a pure function over that data (A4, `pdf-lib`, built-in Helvetica/Courier, header, footer and "Page X of Y" on every page).

- **Included:** identity and programme details, photo, CGPA / SGPA and published semester results, attendance percentages and eligibility (no daily records), verified achievements and event participation, active recognition, verified placement outcomes.
- **Never included:** guardian and emergency contacts, phone, mentoring notes, conduct, internal review remarks, package (CTC), draft results, rejected or correction-requested records.
- **Verification:** records tagged VERIFIED are approved. Open (pending / under review) achievements appear under "Awaiting verification" tagged NOT VERIFIED, only for viewers who may see unverified records.
- Each download writes an audit entry (`STUDENT_PROFILE_EXPORTED`). Downloading does not log a guardian-contact view.
- Limitation: the built-in fonts print Latin text only; other scripts are replaced by `?`.
