# Demo environment

A populated, interconnected Student 360 for demonstrations: 130 students across 4 departments, three academic years of
history, a semester running today, one upcoming, and data in every module, created **through the application's own services**
(validation, permissions and audit included). Credentials: [demo-accounts.md](demo-accounts.md). Development only.

## Run it

Requirements: the local stack (`npm run infra:up`), migrations applied (`npm run db:migrate` or `db:deploy`), `.env` set up
(see [local-setup](development/local-setup.md)), and a seeded registry (the seed runs it itself).

```
npm run db:seed:demo          # create / complete the demo data (idempotent; about 4 minutes the first time, seconds after that)
npm run db:seed:demo:reset    # remove demo data only
```

- **Safe by default:** refuses `NODE_ENV=production` and any `DATABASE_URL` that is not local, unless
  `DEMO_SEED_ALLOW_NON_LOCAL=true`. Never called from deployment. It reads `.env` (never `.env.production`).
- **Idempotent:** every record is looked up by a stable key first; re-running reports "created / already present" and adds
  nothing. An interrupted run resumes where it stopped (workflow steps are conditional on stored state); failed steps are
  listed in the summary and retried next run.
- **Demo-only reset:** removes accounts on `@demo.student360.example`, records they created or that belong to demo
  students, and structure with the `DEMO-` code prefix (plus the stored files). It never touches other data. The
  append-only **audit log is left untouched** (so entries about removed demo records remain), and shared catalogues
  (recognition and conduct categories, grading scheme) are kept.
- Optional: `DEMO_SEED_PASSWORD` changes the shared password.

Verification: `DEMO_E2E=true npx playwright test tests/e2e/demo-environment.spec.ts --workers=1` (needs the app running;
`E2E_BASE_URL` selects another URL; sign-in is rate-limited so the suite paces itself and takes a few minutes).

## What exists

Calendar: today is in academic year **2026-27, odd terms** (semesters 1, 3, 5, 7). History covers 2024-25, 2025-26 and 2026-27;
the even terms of 2026-27 are upcoming. See [Academic timeline](#academic-timeline) for the term dates.

| Structure | Contents |
|---|---|
| Schools | Engineering and Technology; Management Studies (`DEMO-SOET`, `DEMO-SOM`) |
| Departments | Computer Science and Engineering, Electronics and Communication, Mechanical, Management Studies (`DEMO-CSE/ECE/ME/MGT`) |
| Programmes | B.Tech CSE, B.Tech CSE (AI & ML), MCA, B.Tech ECE, B.Tech ME, MBA |
| Batches / sections | Admission years 2022-2026; 13 sections (e.g. BTCSE 2024 A and B) |
| Subjects | 128 (4 per semester); each department owns its copy of common subjects |

| Data | Volume (approx.) |
|---|---|
| Accounts | 49 staff, 130 students (creation dates spread over 2019-2026, see [Account dates](#account-dates)) |
| Results | 72 examinations (end-semester, supplementary, unpublished mid-semester drafts), ~2,050 results |
| Academic operations | 46 semester calendars (28 locked), 420 calendar entries, 245 section lecture plans with 120 master plan versions, 43 published timetables and one draft, ~9,800 scheduled classes (~8,000 completed), 26 rooms, 7 faculty unavailability periods, department pace thresholds (see [Academic operations](#academic-operations)) |
| Attendance | ~600 submitted sessions taken in the lectures themselves (each lecture links to its session), ~6,100 records, 245 faculty assignments, department thresholds (CSE 75 %, ECE 80 %, ME 75 %) and an MBA programme threshold (80 %), 8 corrections |
| Mentoring | 94 mentor assignments (others unassigned on purpose), 188 sessions, 66 follow-ups (completed, overdue, upcoming), 13 interventions |
| Events | 17 events (completed, ongoing, upcoming, cancelled), 65 participations, 26 achievements with certificates |
| Placements | 22 records, all statuses and all four verification states, 7 offer letters |
| Recognition | 31 recognitions across 7 categories, 2 withdrawn, 8 documents |
| Conduct | 9 fictional, neutral cases covering every stage; 2 evidence files |
| Governance | Verification decisions, correction cycles, resubmission, permission change (reversed), role change, document views, audit-log view |

All audit entries were produced by the services. Documents are synthetic one-page PDFs.

## Academic timeline

Two terms per academic year, as the institution runs them (the calendar's first week is registration and orientation):

| Term | Calendar | Teaching | State |
|---|---|---|---|
| 2024-25 odd | 29 Jul 2024 - 3 Jan 2025 | 5 Aug - 13 Dec | finished, calendars locked |
| 2024-25 even | 6 Jan - 30 May 2025 | 13 Jan - 9 May | finished, locked |
| 2025-26 odd | 28 Jul 2025 - 2 Jan 2026 | 4 Aug - 12 Dec | finished, locked |
| 2025-26 even | 5 Jan - 29 May 2026 | 12 Jan - 8 May | finished, locked |
| **2026-27 odd** | 27 Jul 2026 - 29 Jan 2027 | 3 Aug 2026 - 8 Jan 2027 | **running**: classes completed up to today, the rest scheduled |
| 2026-27 even | 1 Feb - 25 Jun 2027 | 8 Feb - 4 Jun | upcoming: plans and timetables published (see below for what is left to do) |

Each calendar carries its registration week, internal assessments I and II, end-semester examinations (as non-working
periods), festival holidays, a Diwali / winter vacation and compensatory working Saturdays. Batches only appear in terms
after their admission (the 2025 batch has no 2024-25 plans; BTCSE 2022 has terms until it graduates), semester numbers follow the
admission year, and staff only teach after their joining date. Lecture attendance exists only for the running term and the one before it, and always belongs to a
lecture that was held.

## Academic operations

Everything is created by the Academic Operations and Subject Management services, in the order a coordinator and faculty would do
it, **under the clock of the day each step happened** (planning two weeks before the term, each class on its date). That is why the
change history, `completedAt` times and audit entries of finished terms carry historical timestamps. Nothing is stored as a progress
figure: every number on the Overview, Progress and Syllabus Progress screens is computed from the lectures and the subtopic records.

- **Master plans:** a published teaching plan (module → topic → subtopic) for every subject taught, with a second published version
  (current industry practice added) for Data Structures, DBMS, Operating Systems, Computer Networks, Software Engineering, Machine
  Learning and Cloud Computing. Section plans are created from the version published at the time.
- **Timetables:** each department has its own slot grid (CSE, ECE, ME: 60-minute periods with break and lunch, ECE and ME have practical-only
  afternoon slots; Management: 90-minute periods). CSE, ECE and ME work Monday-Saturday, Management Monday-Friday. Rooms (classrooms and labs) are per
  department. The generator's conflict checks guarantee no faculty member, room or section is double-booked.
- **Coordinators:** `coordinator.cse` and `coordinator.ece` manage their departments; the administrator manages Mechanical and Management.
- **Teaching pace** (what a faculty member's classes look like):

| Faculty | Pattern |
|---|---|
| `faculty1.cse` | Mixed: ahead in some subjects, on schedule in others, behind in one (and a few classes still unmarked) |
| `faculty2.cse`, `faculty5.cse`, `faculty7.cse`, `faculty1.ece`, `faculty3.ece`, `faculty2.me`, `faculty1.mgt` | On schedule, occasional reschedules |
| `faculty4.cse`, `faculty8.cse`, `faculty1.me`, `faculty2.mgt` | Ahead: cover subtopics before they are due, add doubt-clearing classes |
| `faculty3.cse`, `faculty2.ece`, `faculty3.me`, `faculty3.mgt` | Behind: not-conducted and cancelled classes, catch-up classes, subjects with incomplete syllabus |

  Finished terms are mostly complete (the faculty who were behind leave subjects with pending lectures). The running term shows every
  status: on track, attention required, critical and not scheduled. Reschedules, cancellations, restored classes, extra classes,
  issue reports and faculty unavailability appear in the change history.
- **Left for you to do in the UI:** Mechanical 2025 batch semester 4 and MBA 2026 semester 2 have faculty assigned but some plans not yet
  created (Lecture Planning → Section Plans → New plan); the Electronics upcoming timetable is a generated **draft** that is not published yet
  (Timetable → publish review); the Management upcoming calendars are in **Draft** status. Several classes of the running week are unmarked, so a faculty member can complete them.

## Account dates

Registration charts read `User.createdAt`, so the demo accounts are dated through the institution's history (staff on their joining
dates since January 2019, students in the June-July admission window of their batch, 2024: 60 accounts, 2025: 48, 2026: the new batch, plus staff who
joined between June and December 2026 so that the "new accounts" trend has a shape). Faculty who joined in 2026 only teach the running and upcoming terms. Dates are
derived from the account, never random, and are re-applied identically on every run. Only demo accounts are touched. Accounts that are not demo
accounts are counted in the same chart, so a busy month of real sign-ups will show on it.

## Roles and what to explore

| Role | Sign in as | Try |
|---|---|---|
| Administrator | `admin` | `/admin/audit-logs` (filters, details), `/verification`, `/verification/authorities`, `/admin/access`, `/conduct` (all cases), any student profile → *Record governance* |
| HoD / Dean (CSE) | `hod.cse` | Only CSE students; `/conduct` shows 3 CSE cases; `/verification` limited to CSE; placements without packages. Compare with `hod.ece` (try opening a CSE student: refused) |
| Faculty | `faculty1.cse` | **My classes** (current week, mark an unmarked class completed with the subtopics taught), Progress and Syllabus Progress of the own classes; attendance for assigned subjects; recognise a student; report an incident (sees only own report) |
| Mentor | `mentor1.cse` | `/mentoring` → only own mentees, follow-ups, interventions; `kabir`'s mentor is `mentor1.ece` |
| Examination staff | `exam.cse` | Examinations, drafts vs published, marks import; ECE exams are refused |
| Academic coordinator | `coordinator.cse` | Calendars, Section Plans, Timetable (reschedule, cancel, change room or faculty, add a class, generate and publish), Overview alerts for Computer Science |
| Placement staff | `placement1` | `/placements`, review queue (pending / correction requested / rejected), offer letters |
| Events coordinator | `events1` | `/events`, participation, achievements, verification queue |
| Student | `aarav.sharma` | Own profile, results, attendance, placement (with package), recognition; nothing of other students |

Personas (see demo-accounts.md for logins): **Aarav Sharma** high performer with placement offers and achievements;
**Rohan Verma** average, mentoring and events; **Kabir Rathore** at risk (about 50 % attendance, weak marks, intervention and an
upcoming follow-up); **Ishita Nair** graduated, four offers, one joined, a correction cycle; **Meera Iyer** achievements in
every verification state including a resubmission; **Siddharth Menon** many events and achievements; **Ananya Reddy** five
recognitions plus one withdrawn; **Vikram Chauhan** a conduct case taken through to closure (outcome: not substantiated).

## Known limitations

- **Run time:** the lecture history is replayed day by day through the services (about 8,000 class completions), so the first run takes about 4 minutes. Re-running adds nothing.
  The running term advances with the date: running the seed on a later day also completes the classes of the days in between. Run `db:seed:demo:reset` first
  for a clean start after pulling a version of the seed that changes dates or timetables (an older seed's attendance sessions are not realigned).
- Historical audit entries, change history and `completedAt` values of finished terms carry simulated times; audit entries about accounts and structure carry the real time of the run.
- The timetable opens on the calendar running on the viewed date; a faculty member who teaches several semesters picks another calendar with the *Calendar* filter.
- The Overview and Progress screens open on one running semester (use *All semesters* for the whole department or institution).
- There is no "Attendance Staff" role in the application; faculty record attendance.
- Stored module permissions in your database win over presets, so a role may lack an action (for example Faculty
  *Edit* on Recognition): the seed uses accounts that hold the right permission and does not change permissions.
- Common engineering subjects are separate per department because marks import resolves subjects by owning department.
- The events dashboard's "ongoing" event is dated relative to the day the seed first runs.
- Reset keeps audit entries; re-seeding after a reset adds a new set of audit entries.
- Student photos are not seeded (initials are shown).
