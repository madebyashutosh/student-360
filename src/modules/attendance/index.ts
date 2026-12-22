export * from "./schemas";
export * from "./shared";
export type { AssignmentFilter } from "./sessions";
export { attendancePercent, evaluateEligibility, resolveThreshold } from "./calc";
export {
  correctRecord,
  createSession,
  getAttendanceOptions,
  getSessionDetail,
  knownAcademicYears,
  listAssignments,
  listSessions,
  saveDraftMarks,
  submitSession,
} from "./sessions";
export { assignFaculty, getAssignmentOptions, listFaculty, listManagedAssignments, listThresholds, removeAssignment, removeThreshold, saveThreshold } from "./config";
export {
  getAttendanceDashboard,
  getAttendanceFilterOptions,
  getAttendanceReport,
  getEligibilityReport,
  getStudentAttendance,
} from "./summary";
export type { ReportGroup } from "./summary";
export { buildAttendanceTemplate, commitAttendanceImport, previewAttendanceImport } from "./import";
export { exportEligibilityCsv, exportReportCsv, toCsv } from "./export";
export { correctLectureAttendance, getAttendanceHistory, getLectureAttendance, getMySections, getTeacherClasses, getTeacherSubmissionStatus, markLectureAttendance } from "./teaching";
export type { TeacherSubmissionRow } from "./teaching";
export { isTeacherOnly } from "./scope";
export { getAttendanceAnalytics } from "./analytics";
export type { AnalyticsOptions, AnalyticsScopeKind, AnalyticsStudent, AttendanceAnalytics, MissingSubmission } from "./analytics";
export type { GroupRow, SessionRow, TrendPoint } from "./analytics-calc";
