import type { Grant, Role } from "./types";

const g = (permission: Grant["permission"], scope: Grant["scope"]): Grant => ({
  permission,
  scope,
});

/**
 * Role → grants. Single source of truth for role-based access.
 * Conduct and audit are deliberately limited to Administrator and HoD.
 * Students have no mentoring grant: mentoring notes are internal. A HoD's confidential grant only takes
 * effect when the mentoring module also grants them MANAGE (explicit authorization, see mentoring/scope.ts).
 * Events & Achievements: students submit and read only their own records; mentors read assigned students; creating records
 * (`achievement:write`) and verifying them are separate grants, and the events module's CREATE / APPROVE actions must also be held.
 * Placements: HoD / Dean read department records without the package (CTC) or offer documents; those need `placement:confidential`
 * (staff, administrator, and the student for their own records). Verification is limited to Placement Staff.
 * Keep this a plain table; do not grow it into a policy engine.
 */
export const ROLE_GRANTS: Record<Role, Grant[]> = {
  ADMINISTRATOR: [
    g("student:read", "all"),
    g("student:write", "all"),
    g("academics:read", "all"),
    g("academics:write", "all"),
    g("academics:publish", "all"),
    g("academics:configure", "all"),
    g("attendance:read", "all"),
    g("attendance:write", "all"),
    g("schedule:read", "all"),
    g("schedule:write", "all"),
    g("schedule:complete", "all"),
    g("mentoring:read", "all"),
    g("mentoring:write", "all"),
    g("mentoring:assign", "all"),
    g("mentoring:confidential", "all"),
    g("event:manage", "all"),
    g("achievement:read", "all"),
    g("achievement:write", "all"),
    g("achievement:verify", "all"),
    g("placement:read", "all"),
    g("placement:write", "all"),
    g("placement:confidential", "all"),
    g("recognition:read", "all"),
    g("recognition:write", "all"),
    g("conduct:read", "all"),
    g("conduct:write", "all"),
    g("audit:read", "all"),
    g("report:read", "all"),
  ],
  STUDENT: [
    g("student:read", "self"),
    g("academics:read", "self"),
    g("attendance:read", "self"),
    g("schedule:read", "self"),
    g("achievement:read", "self"),
    g("achievement:submit", "self"),
    g("placement:read", "self"),
    g("placement:confidential", "self"),
    g("recognition:read", "self"),
  ],
  FACULTY: [
    g("student:read", "department"),
    g("academics:read", "department"),
    g("attendance:read", "department"),
    g("attendance:write", "department"),
    g("schedule:read", "department"),
    g("schedule:complete", "department"),
    g("achievement:read", "department"),
    g("achievement:write", "department"),
    g("achievement:verify", "department"),
    g("recognition:write", "department"),
    g("mentoring:refer", "department"),
  ],
  MENTOR: [
    g("student:read", "assigned"),
    g("academics:read", "assigned"),
    g("attendance:read", "assigned"),
    g("mentoring:read", "assigned"),
    g("mentoring:write", "assigned"),
    g("mentoring:confidential", "assigned"),
    g("achievement:read", "assigned"),
    g("recognition:write", "assigned"),
  ],
  EXAMINATION_STAFF: [
    g("student:read", "all"),
    g("academics:read", "department"),
    g("academics:write", "department"),
    g("academics:publish", "department"),
    g("attendance:read", "department"),
  ],
  EVENTS_COORDINATOR: [
    g("event:manage", "all"),
    g("achievement:read", "all"),
    g("achievement:write", "all"),
    g("achievement:verify", "all"),
    g("recognition:write", "all"),
  ],
  PLACEMENT_STAFF: [
    g("student:read", "all"),
    g("placement:read", "all"),
    g("placement:write", "all"),
    g("placement:verify", "all"),
    g("placement:confidential", "all"),
  ],
  ACADEMIC_COORDINATOR: [
    g("student:read", "department"),
    g("academics:read", "department"),
    g("attendance:read", "department"),
    g("schedule:read", "department"),
    g("schedule:write", "department"),
  ],
  HOD_DEAN: [
    g("student:read", "department"),
    g("academics:read", "department"),
    g("attendance:read", "department"),
    g("schedule:read", "department"),
    g("mentoring:read", "department"),
    g("mentoring:confidential", "department"),
    g("achievement:read", "department"),
    g("achievement:verify", "department"),
    g("placement:read", "department"),
    g("recognition:read", "department"),
    g("recognition:write", "department"),
    g("conduct:read", "department"),
    g("conduct:write", "department"),
    g("audit:read", "department"),
    g("report:read", "department"),
  ],
};
