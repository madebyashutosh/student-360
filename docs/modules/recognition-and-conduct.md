# Modules: Student Recognition and Conduct (`src/modules/recognition`, `src/modules/conduct`)

NIRMAN proposal §4.7. Two **separate** modules with different permissions, documents, screens and workflows. Recognition is positive and visible; conduct is private, evidence-based and auditable. They share nothing but the student id: no generic "activity" or "badge" table, and no conduct data is reachable through student profile, directory, timeline or export queries.

**Owns:** `RecognitionCategory`, `RecognitionBadge`, `StudentRecognition`, `RecognitionDocument` (`prisma/models/recognition.prisma`); `ConductCategory`, `ConductCase`, `ConductResponseRequest`, `ConductStudentResponse`, `ConductNote`, `ConductDecision`, `ConductAction`, `ConductDocument`, `ConductEvent` (`prisma/models/conduct.prisma`).
**Depends on:** students (by id), mentoring (shared scope helpers), access, audit, `StorageService`. **Status:** implemented.
**Out of scope:** disciplinary ERP, automated misconduct detection or recommendations, automated penalties/sanctions/academic consequences, public disciplinary badges, discipline rankings, hearing management, parent notifications, public conduct histories.

---

## A. Recognition

### Rules

- **Configuration, not code.** Categories and badges are administrator-managed (`/recognition/settings`). The seven proposal categories (Academic Excellence, Leadership and Initiative, Innovation and Outstanding Contributions, Sports and Cultural Achievements, Volunteering and Social Contributions, Institutional Representation, Discipline and Punctuality) and a few starter badges are inserted **only into an empty catalogue** by the registry sync (`syncModuleRegistry`), so later renames/deactivations are never overridden. Entries are deactivated, never deleted; deactivated entries cannot be used for new records but stay on existing ones.
- **A recognition** = student (by internal id or institutional ID), category, optional badge (must belong to the category), title, optional remarks, recognition date (not in the future), optional issuing department and free-text issuing authority, creator and timestamps.
- **No approval queue (decision).** Recognition is issued by an authorized staff member, so it is an institutional record from the start. The only status is `ACTIVE` / `WITHDRAWN`: withdrawing needs a reason, hides the entry from the student, removes it from statistics, and keeps the row and documents. Corrections are audit-logged field by field (`RECOGNITION_UPDATED`).
- **Documents:** certificates/supporting files (PDF/JPEG/PNG, ≤ 5 MB, signature-checked, ≤ 5 active per recognition) in the private `recognition-documents` bucket at `recognition/<studentId>/<recognitionId>/<documentId>.<ext>`. Opened only through `GET /api/v1/recognition-documents/{id}` (authorized `302` to a short-lived signed URL; views by others than the student are audit-logged). Retired documents and withdrawn records are hidden from the student.
- **Statistics** (`summarize()` in `overview.ts`): total active recognitions, distinct recognized students, by category (with a top-five "most frequently awarded" list), department, batch and year; scope-limited and never include withdrawn entries.

### Permissions

Module action (Access Control) **and** scope grant (`src/lib/permissions/grants.ts`) must both pass. Mentors reach their assigned students through the active mentor assignments.

| Role | Grants | Module actions (preset) |
| --- | --- | --- |
| Administrator | read/write/configure, all | all |
| HoD / Dean | read + write, own department | View, Create, Edit |
| Faculty | read + write, own department | View, Create, Edit |
| Mentor | read + write, assigned students | View, Create, Edit |
| Events Coordinator | read + write, all | View, Create, Edit |
| Student | read, own active records | View |

Module actions: **View** browse; **Create** add; **Edit** edit, withdraw/restore, documents; **Delete** delete an entry made in error (administrator only by default); **Manage** + `recognition:configure` categories and badges. The registry key stays `recognition-conduct` (it predates the split; the display name is "Student Recognition").

### API (`/api/v1`)

| Endpoint | Purpose |
| --- | --- |
| `GET/POST /recognition` | Directory (filters: `q, departmentId, admissionYear, categoryId, badgeId, year, status, page, pageSize`) / create |
| `GET/PATCH/DELETE /recognition/{id}` | Detail / edit / delete |
| `POST /recognition/{id}/status` | `{ status: ACTIVE \| WITHDRAWN, reason }` |
| `POST /recognition/{id}/documents` | Multipart `file` |
| `GET/DELETE /recognition-documents/{id}` | Authorized `302` to a signed URL / retire |
| `GET /recognition/overview`, `GET /recognition/options` | Statistics and filter options within scope |
| `GET/POST /recognition/categories`, `PATCH /recognition/categories/{id}`, `POST /recognition/categories/{id}/badges`, `PATCH /recognition/badges/{id}` | Catalogue (reads for anyone who can record/read; writes administrator only) |
| `GET /students/{id}/recognition` | Records for the profile Recognition tab |

### Screens

`/recognition` overview · `/recognition/records` directory (search, department/batch/category/badge/year filters, pagination, empty and loading states; students see "My recognition") · `/recognition/new` · `/recognition/records/{id}` details, documents, record metadata · `/recognition/settings` badges and categories · student profile › **Recognition** tab.

---

## B. Conduct and disciplinary records (confidential)

### The core safeguard: an allegation is never a finding

- `ConductCase` is the **report**. It starts as `REPORTED` and carries no finding. The institution's **decision** is a separate row (`ConductDecision`), recorded by an authorized person who did not file the report. The finding is never inferred from the report, the category or the status of the case.
- Statistics, badges and views take the finding only from `ConductDecision`; a reported incident is counted as "reported", never as "confirmed".
- **Nothing is automatic.** No row in this module changes marks, attendance eligibility, access, academic status or badges. A formal warning or action is a record of what the institution decided.

### Lifecycle

```
REPORTED ─start review→ UNDER_REVIEW ─request response→ AWAITING_RESPONSE ─student responds→ RESPONSE_RECEIVED
   (UNDER_REVIEW / RESPONSE_RECEIVED / AWAITING_RESPONSE after deadline) ─mark ready→ DECISION_PENDING
DECISION_PENDING ─decision→ CONFIRMED | NOT_SUBSTANTIATED | INCONCLUSIVE ─(communicate)─ close→ CLOSED
```

| Step | Who (grant + module action) | Rules |
| --- | --- | --- |
| Report | `conduct:report` + Create | Starts as an allegation. Editable (with history) until a response is requested; later context goes in notes. |
| Assign reviewer | `conduct:review` + Edit | The assignee gains access to that one case only (module permissions still apply). Must be active staff with module access in the student's department, or an administrator. |
| Start review | review | `REPORTED → UNDER_REVIEW`; records the reviewer if unassigned. |
| Notes | review | Internal, append-only; never shown to the student. |
| Request response | review | Needs a shared summary; optional deadline (today or later) and the evidence to share. **This is the only moment the student learns of the matter and sees anything.** |
| Student response | student, own case, open request | One response per request, timestamped, up to 3 attachments, never overwritten. Late responses are accepted and flagged. Further information needs a new request. |
| Mark ready | review | While a response is awaited this is allowed only after the deadline; the request is then closed without a response. |
| Decision | `conduct:decide` + Approve, **not the reporter** | `CONFIRMED` additionally requires a response request that is no longer open (responded or closed). May be replaced (with a reason, keeping history) until communicated. |
| Formal action | decide | Only against a current `CONFIRMED` finding, before communication. `FORMAL_WARNING` or `OTHER_DISCIPLINARY_ACTION`. |
| Communicate | decide | Explicit step; only for a student who was invited to respond. Shares decision documents. |
| Close | decide | From a decided state; a confirmed case must have been communicated. Finding and history are kept. |

A closed case is read-only (`409`).

### Confidentiality and access (least privilege)

Nobody gets conduct records because of their role alone. For a case, the viewer's level is:

- **FULL** — a `conduct:read` grant that reaches the student (Administrator: all; HoD / Dean: own department), or being the **assigned reviewing authority** of that case; plus the module's `View` action.
- **REPORTER** — the staff member who filed the report sees their own report, their own evidence and the workflow status, nothing from the review.
- **Student** — never uses the staff endpoints (`403`). A student reaches only their own matters that the institution has formally shared (`/conduct/my-cases`): the shared summary, shared evidence, their own responses and attachments, and — only after explicit communication — the finding, formal action, message and decision documents. Internal title, description, notes, rationale, reporter, reviewer and unshared evidence are never included. Another student's or an unshared matter is indistinguishable from a missing one (`404`).

| Role | Grants | Module actions (preset) |
| --- | --- | --- |
| Administrator | report, read, review, decide, statistics; all | all |
| HoD / Dean | report, read, review, decide, statistics; own department | View, Create, Edit, Approve |
| Faculty | report, own department (sees only their own reports) | View, Create |
| Mentor | none (access only by assignment, if an administrator grants module access) | — |
| Student | respond, own case | View |

Module actions: **View** open cases; **Create** report; **Edit** review work (assign, notes, requests, mark ready); **Approve** decisions, actions, communication, closure; **Manage** + an all-scope review grant configures incident categories (administrator).
The Conduct nav entry and tabs appear only to roles holding a conduct staff grant; students have no conduct navigation and reach their matters from a notice on their own profile.

### Audit and history

Two layers, both written in the same transaction as the change:

- **`ConductEvent`** — append-only case history (reported, edited with before/after, reviewer assigned, review started, note added, response requested/submitted, ready, decision, action, communicated, closed, document added/removed), shown to FULL viewers.
- **Audit log** (`CONDUCT_*`, target `CONDUCT`) — who did what and when, including **who opened a case** (`CONDUCT_CASE_VIEWED`), **who read the history** and **who opened a document** (`CONDUCT_DOCUMENT_VIEWED`, also for students). Audit entries carry the case number, student id and ids/enums only: **no allegation text, notes, names or rationale** (the audit viewer is broader than the case).

### Documents

Private `conduct-documents` bucket, key `conduct/<studentId>/<caseId>/<documentId>.<ext>` generated server-side (PDF/JPEG/PNG, ≤ 5 MB, signature-checked, ≤ 10 evidence files per case, ≤ 3 response attachments). Kinds: `EVIDENCE` (private until explicitly shared), `RESPONSE_ATTACHMENT` (the student's, cannot be removed), `DECISION_DOCUMENT` (shared when the outcome is communicated). `GET /api/v1/conduct-documents/{id}` authorizes against the case on every request, audits it, and redirects to a short-lived signed URL; a student who may not open a document gets `404`. Recognition and conduct documents use separate buckets and separate access rules.

### Statistics

`conduct:statistics` (Administrator; HoD / Dean for the department). Counts only, no names or detail: **reported incidents** (all allegations), awaiting review, under review, **confirmed findings**, not substantiated, inconclusive, closed. Closed cases are also counted under their finding; reported incidents are never counted as findings. Broken down by category and year of report.

### API (`/api/v1`)

| Endpoint | Purpose |
| --- | --- |
| `GET/POST /conduct/cases` | Directory within the viewer's authorization (filters: `q, departmentId, admissionYear, categoryId, status, year, page, pageSize`) / report an incident |
| `GET/PATCH /conduct/cases/{id}` | Case (level-dependent; audited) / edit the report |
| `POST /conduct/cases/{id}/assign`, `GET .../reviewers` | Assign reviewing authority / eligible staff |
| `POST /conduct/cases/{id}/start-review`, `/notes`, `/response-request`, `/ready` | Review work |
| `POST /conduct/cases/{id}/decision`, `/action`, `/communicate`, `/close` | Decision work |
| `POST /conduct/cases/{id}/documents` | Multipart `file`, `kind` = `EVIDENCE` \| `DECISION_DOCUMENT` |
| `GET /conduct/cases/{id}/history` | Case history (FULL; audited) |
| `GET /conduct/my-cases`, `GET /conduct/my-cases/{id}`, `POST /conduct/my-cases/{id}/response` | Student: shared matters / submit the response (multipart `body` + ≤ 3 `file`) |
| `GET/DELETE /conduct-documents/{id}` | Authorized `302` to a signed URL (audited) / retire a staff document |
| `GET /conduct/overview`, `GET /conduct/options` | Statistics / filter options |
| `GET/POST /conduct/categories`, `PATCH /conduct/categories/{id}` | Incident categories (writes: administrator) |

### Screens

`/conduct` overview (statistics) · `/conduct/cases` confidential directory · `/conduct/new` report · `/conduct/cases/{id}` case details with actions, student response, notes, decisions, documents and case history · `/conduct/my-cases` the student response interface · `/conduct/settings` incident categories. There is no conduct tab on the student profile for staff.

## Known limitations and decisions for the institution

- **Administrators hold every module action by design** (Access Control cannot restrict them), so they can open any case; every open is audited. The institution should decide whether this is acceptable or whether a dedicated conduct authority should be introduced.
- Reviewing authority beyond Administrator / HoD works through **case assignment**; assignees need Access Control permission on the Conduct module and their module actions decide what they can do. Assigned staff are not shown the Conduct menu entry unless their role holds a conduct grant.
- A faculty member who reported an incident cannot see its outcome; the institution may want to define what a reporter is told.
- A late student response is accepted and flagged rather than refused; the policy on late responses is the institution's.
- A student is told of a matter only through a response request. Outcomes for matters never put to the student are not communicated through this system.
- No notification is sent (e-mail or in-app) when a response is requested; students see the notice on their profile. Notifications would need a decision on wording and data.
- Statistics have no small-number suppression: in a very small department a count can be identifying.
- Recognition has no approval step (decision above); add one only if the institution requires peer verification.
- Retention and anonymisation periods for conduct records are not defined; records are never deleted by the application.
