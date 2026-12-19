# Module: Placement Records (`src/modules/placements`)

**Purpose:** institutional tracking of placement outcomes (NIRMAN proposal §4.6). It records *what happened*; it is not a recruitment or placement-management platform.
**Owns:** `PlacementRecord`, `PlacementRecordEvent`, `PlacementDocument` (`prisma/models/placements.prisma`).
**Out of scope:** recruiter accounts, job postings, applications, drives, interviews, tests, offer workflows, candidate pipelines, recruitment analytics.
**Depends on:** students (by id), mentoring (shared scope helpers), access, audit, `StorageService`. **Status:** implemented.

## Rules

- **One record per offer.** A student has any number of records; nothing about placement is stored on the student. Each record has its own UUID and references `StudentProfile.userId`. A student can be named by internal id (`studentId`) or by the unique institutional student ID (`institutionalId`); unknown students are rejected.
- **Duplicate guard.** `@@unique([studentId, companyKey, designationKey, offerYear])` on case/whitespace-normalised names: the same offer cannot be entered twice (`409`), while other companies, other roles at the same company, or other years remain separate offers.
- **Two independent statuses.** *Placement status* is the outcome (`OFFERED, ACCEPTED, JOINED, DECLINED, WITHDRAWN`). *Verification status* is the institutional review (`PENDING, VERIFIED, REJECTED, CORRECTION_REQUESTED`). They use their own enums (the events module's `VerificationStatus` has different semantics).
- **Years.** `offerYear` (2000 … next year) and optional `joiningYear` are separate; joining cannot precede the offer, and `JOINED` requires a joining year. The rules are applied to the merged record on every edit.
- **Package.** `ctcLpa` (annual CTC in lakhs, `Decimal(7,2)`) is returned only to holders of `placement:confidential` over the student; for everyone else it is `null` and the UI omits it. Statistics never include packages.
- **Verification** (`decide()` in `shared.ts`): `PENDING → VERIFIED | REJECTED | CORRECTION_REQUESTED`; `VERIFIED → REJECTED | CORRECTION_REQUESTED`. Reject and request-correction need remarks. The status change is a conditional update on the status read, so two reviewers cannot both decide.
- **Entering and editing.** A record created or edited by someone who also holds verification rights (module **Approve** + `placement:verify`) is `VERIFIED`; otherwise it is `PENDING` (edits also return rejected / correction-requested records to `PENDING`). Adding or removing a document does the same for non-verifiers. Placement Staff hold both grants, so they are verified on entry; records entered by an Administrator wait for Placement Staff.
- **History is append-only.** Every create, edit (field-by-field before/after), document change and verification decision writes a `PlacementRecordEvent` and an audit entry (`PLACEMENT_*`). History is shown only to staff who may write or verify; package changes are hidden from history viewers who lack the confidential grant.
- **Delete** removes an entry made in error (module **Delete** + `placement:write`), after confirmation, with the deleted record's summary kept in the audit log. Use *Withdrawn* / *Declined* for real offers that did not proceed. Records cascade with the student.
- **Statistics definitions** (`summarize()` in `overview.ts`): *placement records* = every record in the viewer's scope; *unique placed students* = distinct students with at least one record whose status is `OFFERED`, `ACCEPTED` or `JOINED` and whose verification is not `REJECTED`. Several offers to one student therefore never inflate the student count. Year = offer year; company grouping uses the normalised company key.

## Permissions

Module action (Access Control) **and** scope grant (`src/lib/permissions/grants.ts`) must both pass.

| Role | Grants | Default module actions |
| --- | --- | --- |
| Administrator | `placement:read/write/confidential`; all. No `placement:verify` | all |
| Placement Staff | `placement:read/write/verify/confidential`; all students | all |
| HoD / Dean | `placement:read`; own department. No package, documents, history or write | View |
| Student | `placement:read/confidential`; own records only. Students do not submit placement records (not supported) | View |

Module action mapping: **View** browse; **Create** add records; **Edit** edit records and documents; **Approve** verify; **Delete** delete entries made in error. The new **Approve** action is added to existing databases for roles whose preset includes it when the registry syncs (`syncModuleRegistry`); other choices stored in Access Control are never overwritten.

## API (`/api/v1`)

| Endpoint | Purpose |
| --- | --- |
| `GET/POST /placements` | List (filters: `q, departmentId, admissionYear, company, offerYear, status, verificationStatus, page, pageSize`) / create |
| `GET/PATCH/DELETE /placements/{id}` | Detail / edit / delete |
| `POST /placements/{id}/review` | `{ decision: VERIFY \| REJECT \| REQUEST_CORRECTION, remarks }` |
| `GET /placements/{id}/history` | Change history (staff only) |
| `POST /placements/{id}/documents` | Multipart `file` (PDF/JPEG/PNG, ≤ 5 MB, signature-checked, ≤ 5 active per record) |
| `GET/DELETE /placement-documents/{id}` | Authorized `302` to a short-lived signed URL (audit-logged) / retire |
| `GET /placements/overview`, `GET /placements/options` | Statistics and filter options within the viewer's scope |
| `GET /students/{id}/placements` | Records for the profile Placement tab |

## Screens

`/placements` overview and reports (records vs. unique placed students; by offer year, department, company; verification and placement status) · `/placements/records` placed students (search, six filters, pagination) · `/placements/new` add record · `/placements/records/{id}` details, verification, documents, history · student profile › **Placement** tab (every offer separately; package and documents only for authorized viewers). Students see their own records at `/placements/records`.

## Files

Documents live in the private `placement-documents` bucket at `placements/<studentId>/<placementId>/<documentId>.<ext>`, generated server-side; filenames are display-only. Objects are kept when a document is retired and deleted only when its record is deleted.

## Known limitations

Package and offer documents are optional (no rule makes a document mandatory). No CSV export or bulk import. Placement Staff can verify records they entered themselves.
