export const AUDIT_ACTIONS = [
  "USER_CREATED",
  "USER_UPDATED",
  "USER_STATUS_CHANGED",
  "USER_ROLES_CHANGED",
  "USER_INVITATION_SENT",
  "USER_PASSWORD_RESET_REQUESTED",
  "USER_SESSIONS_REVOKED",
  "USER_LOGIN",
  "USER_PASSWORD_SET",
  "USER_PHOTO_UPLOADED",
  "USER_PHOTO_REPLACED",
  "USER_PHOTO_REMOVED",
  "STUDENT_CREATED",
  "STUDENT_UPDATED",
  "STUDENT_ACADEMIC_STATUS_CHANGED",
  "STUDENT_CONTACTS_VIEWED",
  "MODULE_ENABLED",
  "MODULE_DISABLED",
  "MODULE_UPDATED",
  "PERMISSION_CHANGED",
  "ROLE_PRESET_RESET",
  "SUBJECT_CREATED",
  "SUBJECT_UPDATED",
  "SUBJECT_ARCHIVED",
  "SUBJECT_DELETED",
  "SUBJECT_RESTORED",
  "SUBJECT_OFFERING_SAVED",
  "SUBJECT_OFFERING_ARCHIVED",
  "SUBJECT_OFFERING_REMOVED",
  "LECTURE_PLAN_VERSION_CREATED",
  "LECTURE_PLAN_VERSION_UPDATED",
  "LECTURE_PLAN_VERSION_PUBLISHED",
  "LECTURE_PLAN_VERSION_ARCHIVED",
  "LECTURE_PLAN_VERSION_DISCARDED",
  "SUBJECTS_ALLOCATED",
  "SUBJECT_ALLOCATION_REMOVED",
  "GRADING_SCHEME_SAVED",
  "EXAMINATION_CREATED",
  "MARKS_IMPORTED",
  "RESULT_EDITED",
  "RESULTS_PUBLISHED",
  "RESULTS_UNPUBLISHED",
  "STRUCTURE_CREATED",
  "STRUCTURE_UPDATED",
  "STRUCTURE_ACTIVATED",
  "STRUCTURE_DEACTIVATED",
  "STRUCTURE_DELETED",
  "STUDENTS_DIVISION_REASSIGNED",
  "STUDENTS_SECTION_REASSIGNED",
  "ATTENDANCE_SESSION_CREATED",
  "ATTENDANCE_SUBMITTED",
  "ATTENDANCE_CORRECTED",
  "ATTENDANCE_IMPORTED",
  "ATTENDANCE_THRESHOLD_SAVED",
  "ATTENDANCE_ASSIGNMENT_SAVED",
  "ATTENDANCE_ASSIGNMENT_REMOVED",
  "ATTENDANCE_EXPORTED",
  "SCHEDULE_ROOM_SAVED",
  "SCHEDULE_CALENDAR_SAVED",
  "SCHEDULE_SECTION_DATES_CREATED",
  "SCHEDULE_SECTION_DATES_UPDATED",
  "SCHEDULE_SECTION_DATES_RESET",
  "SCHEDULE_PLAN_SAVED",
  "SCHEDULE_PLAN_DELETED",
  "TIMETABLE_GENERATED",
  "TIMETABLE_PUBLISHED",
  "LECTURE_RESCHEDULED",
  "LECTURE_CANCELLED",
  "LECTURE_COMPLETED",
  "LECTURE_STATUS_CHANGED",
  "LECTURE_REASSIGNED",
  "EXTRA_CLASS_CREATED",
  "EXTRA_CLASS_CONVERTED",
  "SCHEDULE_SHIFTED",
  "ACADEMIC_ALERT_CONFIG_SAVED",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export const AUDIT_ACTION_LABELS: Record<AuditAction, string> = {
  USER_CREATED: "User created",
  USER_UPDATED: "User updated",
  USER_STATUS_CHANGED: "Account status changed",
  USER_ROLES_CHANGED: "Roles changed",
  USER_INVITATION_SENT: "Invitation sent",
  USER_PASSWORD_RESET_REQUESTED: "Password reset requested",
  USER_SESSIONS_REVOKED: "Sessions revoked",
  USER_LOGIN: "Signed in",
  USER_PASSWORD_SET: "Password set",
  USER_PHOTO_UPLOADED: "Profile photo uploaded",
  USER_PHOTO_REPLACED: "Profile photo replaced",
  USER_PHOTO_REMOVED: "Profile photo removed",
  STUDENT_CREATED: "Student created",
  STUDENT_UPDATED: "Student updated",
  STUDENT_ACADEMIC_STATUS_CHANGED: "Academic status changed",
  STUDENT_CONTACTS_VIEWED: "Guardian contacts viewed",
  MODULE_ENABLED: "Module enabled",
  MODULE_DISABLED: "Module disabled",
  MODULE_UPDATED: "Module updated",
  PERMISSION_CHANGED: "Permissions changed",
  ROLE_PRESET_RESET: "Role preset restored",
  SUBJECT_CREATED: "Subject created",
  SUBJECT_UPDATED: "Subject updated",
  SUBJECT_ARCHIVED: "Subject archived",
  SUBJECT_DELETED: "Subject deleted",
  SUBJECT_RESTORED: "Subject restored",
  SUBJECT_OFFERING_SAVED: "Subject offering saved",
  SUBJECT_OFFERING_ARCHIVED: "Subject offering archived",
  SUBJECT_OFFERING_REMOVED: "Subject offering removed",
  LECTURE_PLAN_VERSION_CREATED: "Lecture plan version created",
  LECTURE_PLAN_VERSION_UPDATED: "Lecture plan draft updated",
  LECTURE_PLAN_VERSION_PUBLISHED: "Lecture plan version published",
  LECTURE_PLAN_VERSION_ARCHIVED: "Lecture plan version archived",
  LECTURE_PLAN_VERSION_DISCARDED: "Lecture plan draft discarded",
  SUBJECTS_ALLOCATED: "Subjects allocated",
  SUBJECT_ALLOCATION_REMOVED: "Subject allocation removed",
  GRADING_SCHEME_SAVED: "Grading scheme saved",
  EXAMINATION_CREATED: "Examination created",
  MARKS_IMPORTED: "Marks imported",
  RESULT_EDITED: "Draft result edited",
  RESULTS_PUBLISHED: "Results published",
  RESULTS_UNPUBLISHED: "Results withdrawn",
  STRUCTURE_CREATED: "Institutional structure created",
  STRUCTURE_UPDATED: "Institutional structure updated",
  STRUCTURE_ACTIVATED: "Institutional structure activated",
  STRUCTURE_DEACTIVATED: "Institutional structure deactivated",
  STRUCTURE_DELETED: "Institutional structure deleted",
  STUDENTS_DIVISION_REASSIGNED: "Students moved between divisions (before sections)",
  STUDENTS_SECTION_REASSIGNED: "Students moved between sections",
  ATTENDANCE_SESSION_CREATED: "Attendance session created",
  ATTENDANCE_SUBMITTED: "Attendance submitted",
  ATTENDANCE_CORRECTED: "Attendance corrected",
  ATTENDANCE_IMPORTED: "Attendance imported",
  ATTENDANCE_THRESHOLD_SAVED: "Attendance threshold saved",
  ATTENDANCE_ASSIGNMENT_SAVED: "Faculty subject assignment saved",
  ATTENDANCE_ASSIGNMENT_REMOVED: "Faculty subject assignment removed",
  ATTENDANCE_EXPORTED: "Attendance report exported",
  SCHEDULE_ROOM_SAVED: "Room or lab saved",
  SCHEDULE_CALENDAR_SAVED: "Semester calendar saved",
  SCHEDULE_SECTION_DATES_CREATED: "Section semester dates set",
  SCHEDULE_SECTION_DATES_UPDATED: "Section semester dates changed",
  SCHEDULE_SECTION_DATES_RESET: "Section semester dates reset to default",
  SCHEDULE_PLAN_SAVED: "Lecture plan saved",
  SCHEDULE_PLAN_DELETED: "Lecture plan deleted",
  TIMETABLE_GENERATED: "Timetable generated",
  TIMETABLE_PUBLISHED: "Timetable published",
  LECTURE_RESCHEDULED: "Lecture rescheduled",
  LECTURE_CANCELLED: "Lecture cancelled",
  LECTURE_COMPLETED: "Lecture marked completed",
  LECTURE_STATUS_CHANGED: "Lecture status changed",
  LECTURE_REASSIGNED: "Lecture faculty changed",
  EXTRA_CLASS_CREATED: "Extra class created",
  EXTRA_CLASS_CONVERTED: "Extra class converted to required session",
  SCHEDULE_SHIFTED: "Schedule shifted",
  ACADEMIC_ALERT_CONFIG_SAVED: "Academic alert thresholds saved",
};

export type AuditTargetType = "USER" | "STUDENT" | "MODULE" | "ROLE" | "SUBJECT" | "EXAMINATION" | "GRADING_SCHEME" | "STRUCTURE" | "ATTENDANCE" | "SCHEDULE";

export interface AuditEntryView {
  id: string;
  action: string;
  actorId: string | null;
  actorLabel: string | null;
  targetType: string;
  targetId: string | null;
  targetLabel: string | null;
  summary: string;
  changes: unknown;
  createdAt: Date;
}

export interface PageWindow {
  page: number;
  pageCount: number;
  /** 1-based index of the first / last record on this page (0 when empty). */
  first: number;
  last: number;
  hasPrevious: boolean;
  hasNext: boolean;
}

/** Clamps a requested page into range and derives the numbers shown by pagination controls. */
export function pageWindow(total: number, requestedPage: number, pageSize: number): PageWindow {
  const pageCount = Math.max(Math.ceil(total / pageSize), 1);
  const page = Math.min(Math.max(Math.trunc(requestedPage) || 1, 1), pageCount);
  return {
    page,
    pageCount,
    first: total === 0 ? 0 : (page - 1) * pageSize + 1,
    last: Math.min(page * pageSize, total),
    hasPrevious: page > 1,
    hasNext: page < pageCount,
  };
}
