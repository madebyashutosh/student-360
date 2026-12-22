# Demo accounts (development only)

> **Demonstration only.** These accounts exist after `npm run db:seed:demo`. They are fictional and share one published
> password. The login page's *Evaluator walkthrough* dropdown signs anyone in as one of the personas (server-side), so
> the database they live in must hold fictional data only.

**Password for every account:** `Student360@Demo1` (override with `DEMO_SEED_PASSWORD` before seeding).
**Domain:** `@demo.student360.example`. All accounts are active and sign in through the normal `/login` page.

**Password drift:** if the walkthrough reports that it cannot sign in, the stored passwords no longer match the password the app uses. `npm run db:demo:fix-passwords` lists the mismatches (dry run); add `-- --confirm` to fix them. It updates only the credential password of the walkthrough personas, in one transaction, and never creates users or touches other data. To target another database, load that environment first.

**Switching:** while signed in as any demo account (development only), the profile menu has *Switch demo user*, which signs in as another persona through the normal flow. See [dashboard module](modules/dashboard.md).

## Staff accounts

| Email | Name | Role | Department | Scope | What to explore |
|---|---|---|---|---|---|
| `admin@demo.student360.example` | Aditi Kulkarni | Administrator | — | All data and administration | System administrator: users, access control, audit and governance |
| `admin.registrar@demo.student360.example` | Manoj Tripathi | Administrator | — | All data and administration | Second administrator (registrar office) |
| `hod.cse@demo.student360.example` | Dr. Suresh Iyer | HoD / Dean | CSE | Own department | Head of Computer Science and Engineering |
| `dean.engg@demo.student360.example` | Dr. Vasudevan Nair | HoD / Dean | CSE | Own department | Dean, School of Engineering and Technology (department scope: CSE) |
| `hod.ece@demo.student360.example` | Dr. Anjali Deshmukh | HoD / Dean | ECE | Own department | Head of Electronics and Communication |
| `hod.me@demo.student360.example` | Dr. Prakash Menon | HoD / Dean | ME | Own department | Head of Mechanical Engineering |
| `hod.mgt@demo.student360.example` | Dr. Rashmi Agarwal | HoD / Dean | MGT | Own department | Head of Management Studies |
| `faculty1.cse@demo.student360.example` | Dr. Meenakshi Raman | Faculty | CSE | Own department | CSE faculty (attendance, recognition, reporting) |
| `faculty2.cse@demo.student360.example` | Prof. Anil Deshpande | Faculty | CSE | Own department | CSE faculty |
| `faculty3.cse@demo.student360.example` | Dr. Farhan Qureshi | Faculty | CSE | Own department | CSE faculty |
| `faculty4.cse@demo.student360.example` | Prof. Lakshmi Narayanan | Faculty | CSE | Own department | CSE faculty |
| `faculty5.cse@demo.student360.example` | Dr. Pradeep Joshi | Faculty | CSE | Own department | CSE faculty |
| `faculty7.cse@demo.student360.example` | Dr. Sandeep Kulshreshtha | Faculty | CSE | Own department | CSE faculty |
| `faculty8.cse@demo.student360.example` | Prof. Nisha Thakkar | Faculty | CSE | Own department | CSE faculty |
| `faculty6.cse@demo.student360.example` | Prof. Ayesha Siddiqui | Faculty | CSE | Own department | CSE faculty, joined November 2026 (teaches the upcoming semester only) |
| `faculty1.ece@demo.student360.example` | Dr. Sunita Banerjee | Faculty | ECE | Own department | ECE faculty |
| `faculty2.ece@demo.student360.example` | Prof. Harish Rao | Faculty | ECE | Own department | ECE faculty |
| `faculty3.ece@demo.student360.example` | Dr. Naveen Kulkarni | Faculty | ECE | Own department | ECE faculty |
| `faculty4.ece@demo.student360.example` | Dr. Ritu Saxena | Faculty | ECE | Own department | ECE faculty, joined September 2026 (teaches the upcoming semester only) |
| `faculty1.me@demo.student360.example` | Dr. Rajiv Malhotra | Faculty | ME | Own department | ME faculty |
| `faculty2.me@demo.student360.example` | Prof. Shalini Pillai | Faculty | ME | Own department | ME faculty |
| `faculty3.me@demo.student360.example` | Dr. Gurpreet Bedi | Faculty | ME | Own department | ME faculty |
| `faculty4.me@demo.student360.example` | Prof. Karthik Subramaniam | Faculty | ME | Own department | ME faculty, joined October 2026 (teaches the upcoming semester only) |
| `faculty1.mgt@demo.student360.example` | Dr. Kavita Mehrotra | Faculty | MGT | Own department | Management faculty |
| `faculty2.mgt@demo.student360.example` | Prof. Arvind Subramanian | Faculty | MGT | Own department | Management faculty |
| `faculty3.mgt@demo.student360.example` | Dr. Tanvi Oberoi | Faculty | MGT | Own department | Management faculty |
| `faculty4.mgt@demo.student360.example` | Dr. Neelam Bansal | Faculty | MGT | Own department | Management faculty, joined November 2026 (teaches the upcoming semester only) |
| `mentor1.cse@demo.student360.example` | Prof. Deepa Venkatesh | Mentor | CSE | Assigned mentees | Mentor for CSE and AI/ML mentees |
| `mentor2.cse@demo.student360.example` | Dr. Imran Sheikh | Mentor | CSE | Assigned mentees | Mentor for CSE mentees |
| `mentor3.cse@demo.student360.example` | Prof. Rekha Hegde | Mentor | CSE | Assigned mentees | Mentor for CSE and MCA mentees |
| `mentor4.cse@demo.student360.example` | Prof. Sanjay Kapoor | Mentor | CSE | Assigned mentees | Mentor for senior CSE mentees |
| `mentor1.ece@demo.student360.example` | Prof. Nandini Rao | Mentor | ECE | Assigned mentees | Mentor for ECE mentees |
| `mentor2.ece@demo.student360.example` | Dr. Vivek Tiwari | Mentor | ECE | Assigned mentees | Mentor for ECE mentees |
| `mentor1.me@demo.student360.example` | Prof. Ashok Naik | Mentor | ME | Assigned mentees | Mentor for ME mentees |
| `mentor2.me@demo.student360.example` | Prof. Pooja Bhatia | Mentor | ME | Assigned mentees | Mentor for ME mentees |
| `mentor1.mgt@demo.student360.example` | Dr. Charu Saxena | Mentor | MGT | Assigned mentees | Mentor for MBA mentees |
| `mentor2.mgt@demo.student360.example` | Prof. Rahul Dutta | Mentor | MGT | Assigned mentees | Mentor for MBA mentees |
| `exam.cse@demo.student360.example` | Ramesh Pawar | Examination Staff | CSE | Own department (marks, results) | Examination staff, Computer Science (department-scoped marks and results) |
| `exam.ece@demo.student360.example` | Kritika Sood | Examination Staff | ECE | Own department (marks, results) | Examination staff, Electronics |
| `exam.me@demo.student360.example` | Dinesh Yadav | Examination Staff | ME | Own department (marks, results) | Examination staff, Mechanical |
| `exam.mgt@demo.student360.example` | Farah Khan | Examination Staff | MGT | Own department (marks, results) | Examination staff, Management |
| `coordinator.cse@demo.student360.example` | Dr. Leela Chandran | Academic Coordinator | CSE | Own department (calendar, planning) | Academic coordinator, Computer Science (calendar, lecture planning) |
| `coordinator.ece@demo.student360.example` | Prof. Mohan Reddy | Academic Coordinator | ECE | Own department (calendar, planning) | Academic coordinator, Electronics |
| `placement1@demo.student360.example` | Neha Kapadia | Placement Staff | — | All students (placement) | Placement officer (records offers, verifies placement records) |
| `placement2@demo.student360.example` | Sameer Joshi | Placement Staff | — | All students (placement) | Placement officer |
| `placement3@demo.student360.example` | Pooja Anand | Placement Staff | — | All students (placement) | Placement officer, joined December 2026 |
| `events1@demo.student360.example` | Aditya Rao | Events Coordinator | — | All students (events) | Events coordinator (events, participation, achievements) |
| `events2@demo.student360.example` | Sana Mirza | Events Coordinator | — | All students (events) | Events coordinator |
| `events3@demo.student360.example` | Rohit Menon | Events Coordinator | — | All students (events) | Events coordinator, joined August 2026 |

There is no separate "Attendance Staff" role in the application: attendance is recorded by **Faculty** assigned to a
subject and section (use any `faculty*` account) and configured by Administrators.

## Student accounts

All 130 demo students sign in with `<first>.<last>@demo.student360.example` (for example `aarav.sharma@…`). The
personas below are the richest records; see [demo-environment.md](demo-environment.md) for what each one shows.

| Persona | Student | Institutional ID | Cohort | Login |
|---|---|---|---|---|
| High-performing student | Aarav Sharma | `DS23-BTCSE-A01` | BTCSE-2023-A | `aarav.sharma` |
| Average-performing student | Rohan Verma | `DS24-BTCSE-A02` | BTCSE-2024-A | `rohan.verma` |
| At-risk student | Kabir Rathore | `DS24-BTECE-A03` | BTECE-2024-A | `kabir.rathore` |
| Placement-success student | Ishita Nair | `DS22-BTCSE-A01` | BTCSE-2022-A | `ishita.nair` |
| Student with pending verification | Meera Iyer | `DS24-BTCSE-B02` | BTCSE-2024-B | `meera.iyer` |
| Active event participant | Siddharth Menon | `DS24-BTAIML-A03` | BTAIML-2024-A | `siddharth.menon` |
| Student with recognition history | Ananya Reddy | `DS25-BTCSE-A01` | BTCSE-2025-A | `ananya.reddy` |
| Student in the conduct workflow | Vikram Chauhan | `DS24-BTME-A02` | BTME-2024-A | `vikram.chauhan` |
