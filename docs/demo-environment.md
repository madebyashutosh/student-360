# Demo environment

A populated, interconnected Student 360 for demonstrations: 130 students across 4 departments, three academic years of
history, and data in every module, created **through the application's own services** (validation, permissions and audit
included). Credentials: [demo-accounts.md](demo-accounts.md). Development only.

## Run it

Requirements: the local stack (`npm run infra:up`), migrations applied (`npm run db:migrate` or `db:deploy`), `.env` set up
(see [local-setup](development/local-setup.md)), and a seeded registry (the seed runs it itself).

```
npm run db:seed:demo          # create / complete the demo data (idempotent, ~1 minute)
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

Calendar: today is in academic year **2026-27, semester 1 (odd)**. History covers 2024-25, 2025-26 and 2026-27.

| Structure | Contents |
|---|---|
| Schools | Engineering and Technology; Management Studies (`DEMO-SOET`, `DEMO-SOM`) |
| Departments | Computer Science and Engineering, Electronics and Communication, Mechanical, Management Studies (`DEMO-CSE/ECE/ME/MGT`) |
| Programmes | B.Tech CSE, B.Tech CSE (AI & ML), MCA, B.Tech ECE, B.Tech ME, MBA |
| Batches / sections | Admission years 2022-2026; 13 sections (e.g. BTCSE 2024 A and B) |
| Subjects | 128 (4 per semester); each department owns its copy of common subjects |

| Data | Volume (approx.) |
|---|---|
| Accounts | 41 staff, 130 students |
| Results | 72 examinations (end-semester, supplementary, unpublished mid-semester drafts), ~2,050 results |
| Attendance | 700 submitted sessions, ~7,160 records, 92 faculty assignments, department thresholds (CSE 75 %, ECE 80 %, ME 75 %) and an MBA programme threshold (80 %), 8 corrections |
| Mentoring | 94 mentor assignments (others unassigned on purpose), 188 sessions, 66 follow-ups (completed, overdue, upcoming), 13 interventions |
| Events | 17 events (completed, ongoing, upcoming, cancelled), 65 participations, 26 achievements with certificates |
| Placements | 22 records, all statuses and all four verification states, 7 offer letters |
| Recognition | 31 recognitions across 7 categories, 2 withdrawn, 8 documents |
| Conduct | 9 fictional, neutral cases covering every stage; 2 evidence files |
| Governance | Verification decisions, correction cycles, resubmission, permission change (reversed), role change, document views, audit-log view |

All audit entries were produced by the services. Documents are synthetic one-page PDFs.

## Roles and what to explore

| Role | Sign in as | Try |
|---|---|---|
| Administrator | `admin` | `/admin/audit-logs` (filters, details), `/verification`, `/verification/authorities`, `/admin/access`, `/conduct` (all cases), any student profile → *Record governance* |
| HoD / Dean (CSE) | `hod.cse` | Only CSE students; `/conduct` shows 3 CSE cases; `/verification` limited to CSE; placements without packages. Compare with `hod.ece` (try opening a CSE student: refused) |
| Faculty | `faculty1.cse` | Attendance for assigned subjects; recognise a student; report an incident (sees only own report) |
| Mentor | `mentor1.cse` | `/mentoring` → only own mentees, follow-ups, interventions; `kabir`'s mentor is `mentor1.ece` |
| Examination staff | `exam.cse` | Examinations, drafts vs published, marks import; ECE exams are refused |
| Academic coordinator | `coordinator.cse` | Subjects, calendar and planning screens |
| Placement staff | `placement1` | `/placements`, review queue (pending / correction requested / rejected), offer letters |
| Events coordinator | `events1` | `/events`, participation, achievements, verification queue |
| Student | `aarav.sharma` | Own profile, results, attendance, placement (with package), recognition; nothing of other students |

Personas (see demo-accounts.md for logins): **Aarav Sharma** high performer with placement offers and achievements;
**Rohan Verma** average, mentoring and events; **Kabir Rathore** at risk (40 % attendance, weak marks, intervention and an
upcoming follow-up); **Ishita Nair** graduated, four offers, one joined, a correction cycle; **Meera Iyer** achievements in
every verification state including a resubmission; **Siddharth Menon** many events and achievements; **Ananya Reddy** five
recognitions plus one withdrawn; **Vikram Chauhan** a conduct case taken through to closure (outcome: not substantiated).

## Known limitations

- **Academic Operations** (semester calendars, lecture plans, timetables, teaching progress) and teaching-plan versions are
  **not seeded**; the Subject Management catalogue, offerings and faculty assignments are.
- There is no "Attendance Staff" role in the application; faculty record attendance.
- Stored module permissions in your database win over presets, so a role may lack an action (for example Faculty
  *Edit* on Recognition): the seed uses accounts that hold the right permission and does not change permissions.
- Common engineering subjects are separate per department because marks import resolves subjects by owning department.
- The events dashboard's "ongoing" event is dated relative to the day the seed first runs.
- Reset keeps audit entries; re-seeding after a reset adds a new set of audit entries.
- Student photos are not seeded (initials are shown).
