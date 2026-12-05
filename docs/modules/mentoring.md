# Module: Mentoring (`src/modules/mentoring`)

**Purpose:** mentor assignments, feedback, observations, interventions. **Owns:** MentorAssignment, MentoringNote, Intervention.
**Rules:** mentors only access assigned students (`Actor.assignedStudentIds` is derived from MentorAssignment).
**Permissions:** `mentoring:read` / `mentoring:write`.
**API:** `/api/v1/mentor-assignments`, `/api/v1/students/{id}/mentoring`.
**Depends on:** students, users, audit. **Status:** not implemented.
