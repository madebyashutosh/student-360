# Administrator guide

In-app: **Help → Attendance & Eligibility → Eligibility and thresholds guide**.

## Configure thresholds (Attendance → Thresholds & assignments)

Choose **Applies to** (Whole institution, Department, Program, Subject), the target, **Minimum attendance (%)** (0–100, up to two decimals) and an optional note, then **Save threshold**. No requirement is built in; enter what your institution's rules state.

Precedence: Subject > Program > Department > Institution. Semester summaries ignore subject thresholds. Institution scope needs an administrator with access to all departments.

Changing a value closes the old row (end date) and opens a new one; **Show history** lists earlier values. Eligibility is always evaluated with the thresholds in force now; attendance records are never changed by a threshold change. Past decisions are explained by the dated rows and the audit log. **Remove** ends a threshold.

## Faculty assignments

Assign Faculty member → Academic year, Program, Section, Semester, Subject. Faculty must be active, hold the Faculty role and belong to the subject's department. Without an assignment faculty cannot mark, import or correct.

## Review

Dashboard: students tracked, subjects, sessions, overall attendance, below threshold, distribution. Eligibility and Reports pages give details with filters and CSV export.

## Permissions and audit

See [../permissions.md](../permissions.md). Session creation, submission, correction, import, threshold and assignment changes and exports appear in Audit logs under Attendance. After upgrading an existing database, review module permissions (presets only apply to new modules).
