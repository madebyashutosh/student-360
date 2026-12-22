# Attendance and Eligibility (`src/modules/attendance`)

> **Terminology (ADR-0004, ADR-0005):** the structure is School → Department → Program → Section. In this module `sectionId` identifies the **Section**, which belongs to one Program and carries its admission year, so Section A of 2025 and Section A of 2026 never share rosters, sessions or assignments. Admission year is an attribute, not an entity; there is no Batch, Division or Cohort. Thresholds use level `PROGRAM` with optional `programId` and `admissionYear` (null year = all years).

Session-wise attendance, calculated percentages, configurable eligibility thresholds, bulk import, corrections and reports (proposal §4.3). MVP scope: no GPS or biometric capture, no timetable, no parent notifications, no condonation workflow.

| Document | Contents |
|---|---|
| [architecture.md](architecture.md) | Boundaries, components, data flow, design decisions |
| [database-schema.md](database-schema.md) | Models, constraints, indexes, migration |
| [api-reference.md](api-reference.md) | Every route handler |
| [business-rules.md](business-rules.md) | Calculation, eligibility, thresholds, corrections |
| [permissions.md](permissions.md) | Permission matrix and scope rules |
| [import-guide.md](import-guide.md) | File format and import validation |
| [testing.md](testing.md) | Tests and edge cases |
| [operations.md](operations.md) | Setup, migrations, troubleshooting, rollback |
| [user-guides/](user-guides) | Student, faculty and administrator guides (mirrors the in-app Help) |
| [diagrams/](diagrams) | `attendance-flow.mmd`, `attendance-erd.mmd` |

In-app help lives in `src/modules/help/content/guides-attendance.ts` (category "Attendance & Eligibility"); contextual links are keys in `src/modules/help/links.ts` (`attendance*`) used through `HelpHint`.

## Routes (UI)

| Route | Who | Purpose |
|---|---|---|
| `/attendance` | staff (students are redirected) | Dashboard |
| `/attendance/students/[id]` | student (self) or staff in scope | Semester and subject attendance, history, corrections |
| `/attendance/mark` | Create | Manual entry |
| `/attendance/import` | Create | Bulk import |
| `/attendance/eligibility` | View | Eligible / below / not evaluated |
| `/attendance/reports` | View (export needs Export) | Grouped reports |
| `/attendance/settings` | Manage | Thresholds and faculty assignments |

## Unresolved institutional decisions

Student 360 does not invent policy. These need an institutional answer:

1. The required attendance percentage (none is shipped; everyone is "not yet evaluated" until configured).
2. Whether Excused (medical, duty leave) should be excluded from conducted sessions (condonation). Today it counts as conducted, not attended.
3. Whether Late counts as attended (currently yes).
4. Which month starts the academic year (the default year list assumes June; it only seeds the selector).
5. Whether eligibility decisions must be frozen per exam cycle (today they are recomputed; thresholds keep dated history).

## External references

Next.js [Authentication](https://nextjs.org/docs/app/guides/authentication), [Data Security](https://nextjs.org/docs/app/guides/data-security), [Forms](https://nextjs.org/docs/app/guides/forms); Prisma [ORM](https://www.prisma.io/docs/orm), [Transactions](https://www.prisma.io/docs/orm/prisma-client/queries/transactions); PostgreSQL [Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [Indexes](https://www.postgresql.org/docs/current/indexes.html), [Transactions](https://www.postgresql.org/docs/current/tutorial-transactions.html); OWASP [Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html), [File Upload](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html); [Mermaid](https://mermaid.js.org/intro/). This project pins Next.js 16 and Prisma 7; check `node_modules/next/dist/docs/` for version-specific behaviour.

## Teacher experience

Faculty whose only role is FACULTY (`isTeacherOnly`) get a separate, class-first interface; HODs, administrators and other staff keep the institutional dashboard.

- **Calendar** (`/attendance`): a month of the teacher's own classes, read from the Academic Operations timetable (`LectureSession` where `facultyId` is the teacher; cancelled and not-held classes excluded). Day colours: green all taken, amber waiting/draft/upcoming, red a past class with no submitted attendance (no stricter institutional rule exists, so "missed" means exactly that), grey no class.
- **Take attendance** (`/attendance/take/[lectureId]`): the student list for that class. Present/Absent, Mark all present, search by name or ID, live counts, Save draft, two-step Submit. Opening the page creates nothing.
- **My sections** (`/attendance/my-sections`): the teacher's `FacultySubjectAssignment` rows, latest year first. **History** (`/attendance/history`): one row per class, no per-student detail.
- **Edit after submitting**: the teacher can open a submitted class, change statuses and save with one reason (at least 5 characters). The edit is all-or-nothing; each change writes an `AttendanceCorrection` row and an `ATTENDANCE_CORRECTED` audit entry, so the original marks stay in history. Mark all present / Mark all absent are available while marking or editing.
- **API**: `POST /api/v1/attendance/lectures/[id]/draft|submit|correct`. The class is identified only by the timetable entry id; the server derives subject, section, date and slot, and creates the attendance session itself.

**No class creation.** Teachers cannot create classes, sections or schedules. For teachers `createSession` (and so `POST /sessions`) requires a matching timetable entry of their own (`assertOwnScheduledClass`); without one it returns 403. Marking also needs the assignment check that already existed (`authorizeSessionWrite`). Another teacher's class returns 404.

**Reads are scoped too:** for teachers `listSessions` returns only assigned subject-sections and `getSessionDetail` requires the assignment. Eligibility, reports, import, thresholds and the old Mark screen redirect teachers to the calendar. Submitting remains atomic (one winner), and creation, submission and corrections are audited as before. Administrators can still use the institutional screens; bulk import is unchanged.
