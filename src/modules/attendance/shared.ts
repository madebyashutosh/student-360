import type { StructureTree } from "@/modules/institution/shared";

export const MODULE = "attendance";

export const ATTENDANCE_STATUSES = ["PRESENT", "LATE", "ABSENT", "EXCUSED"] as const;
export type AttendanceStatusValue = (typeof ATTENDANCE_STATUSES)[number];

export const STATUS_LABELS: Record<AttendanceStatusValue, string> = {
  PRESENT: "Present",
  LATE: "Late",
  ABSENT: "Absent",
  EXCUSED: "Excused",
};

/**
 * Statuses that count as attended. Every submitted session counts as conducted. Excused absences are
 * conducted but not attended: there is no condonation workflow, so an institution that wants them
 * excluded from the total must decide that policy first.
 */
export const ATTENDED_STATUSES: readonly AttendanceStatusValue[] = ["PRESENT", "LATE"];

export const ELIGIBILITY_STATUSES = ["ELIGIBLE", "BELOW_THRESHOLD", "NOT_EVALUATED"] as const;
export type EligibilityStatus = (typeof ELIGIBILITY_STATUSES)[number];

export const ELIGIBILITY_LABELS: Record<EligibilityStatus, string> = {
  ELIGIBLE: "Eligible",
  BELOW_THRESHOLD: "Below threshold",
  NOT_EVALUATED: "Not yet evaluated",
};

export const THRESHOLD_LEVELS = ["INSTITUTION", "DEPARTMENT", "PROGRAM", "SUBJECT"] as const;
export type ThresholdLevel = (typeof THRESHOLD_LEVELS)[number];

export const THRESHOLD_LEVEL_LABELS: Record<ThresholdLevel, string> = {
  INSTITUTION: "Whole institution",
  DEPARTMENT: "Department",
  PROGRAM: "Program",
  SUBJECT: "Subject",
};

export const ATTENDANCE_IMPORT_LIMITS = {
  maxRows: 5000,
  maxBytes: 5 * 1024 * 1024,
  extensions: [".xlsx", ".csv"],
} as const;

export const MAX_SLOT = 12;

/** Columns of an attendance file. Context (year, semester, section) is chosen on screen, not in the file. */
export const IMPORT_COLUMNS = [
  { key: "studentId", header: "Student ID", required: true, hints: ["student id", "studentid", "institutional id", "admission number", "admission no", "enrollment", "enrolment", "roll"] },
  { key: "subjectCode", header: "Subject Code", required: true, hints: ["subject code", "subjectcode", "course code", "subject"] },
  { key: "date", header: "Date", required: true, hints: ["date", "session date", "class date"] },
  { key: "status", header: "Status", required: true, hints: ["status", "attendance", "attendance status"] },
  { key: "slot", header: "Session No", required: false, hints: ["session no", "session", "slot", "period", "lecture"] },
] as const;
export type ImportColumnKey = (typeof IMPORT_COLUMNS)[number]["key"];

export interface AttendanceContext {
  academicYear: string;
  semester: number;
  sectionId: string;
}

export interface SubjectChoice {
  id: string;
  code: string;
  name: string;
  /** Where the subject is offered; the offering, not the subject, defines department and semester. */
  offerings: { departmentId: string; semester: number; programId: string | null; admissionYear: number | null; sectionId: string | null; academicYear: string | null }[];
}

export interface AttendanceOptions {
  /** Hierarchy limited to the actor's departments, for dependent selectors. */
  structure: StructureTree;
  subjects: SubjectChoice[];
  /** Combinations the actor is assigned to. Empty for unrestricted actors. */
  assignments: AssignmentView[];
  /** True when the actor may mark attendance for any subject in scope (no assignment needed). */
  unrestricted: boolean;
  academicYears: string[];
}

export interface SessionView {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  programName: string;
  admissionYear: number;
  semester: number;
  academicYear: string;
  date: string;
  slot: number;
  topic: string | null;
  status: "OPEN" | "SUBMITTED";
  records: number;
  present: number;
  createdAt: Date;
  submittedAt: Date | null;
}

export interface RosterEntry {
  studentId: string;
  name: string;
  institutionalId: string | null;
  status: AttendanceStatusValue | null;
}

export interface CorrectionView {
  id: string;
  studentId: string;
  studentName: string;
  fromStatus: AttendanceStatusValue | null;
  toStatus: AttendanceStatusValue;
  reason: string;
  correctedBy: string;
  createdAt: Date;
}

export interface SessionDetail {
  session: SessionView;
  roster: RosterEntry[];
  corrections: CorrectionView[];
  canMark: boolean;
  canCorrect: boolean;
}

export interface ThresholdView {
  id: string;
  level: ThresholdLevel;
  scopeLabel: string;
  departmentId: string | null;
  programId: string | null;
  admissionYear: number | null;
  subjectId: string | null;
  minPercent: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  createdBy: string;
  note: string | null;
}

export interface AssignmentView {
  id: string;
  facultyId: string;
  facultyName: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  programName: string;
  admissionYear: number;
  academicYear: string;
}

export interface SubjectAttendance {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  attended: number;
  conducted: number;
  percent: number | null;
  threshold: number | null;
  status: EligibilityStatus;
  /** Why the status is NOT_EVALUATED. */
  reason: "NO_SESSIONS" | "NO_THRESHOLD" | null;
}

export interface SemesterAttendance {
  semester: number;
  academicYear: string | null;
  attended: number;
  conducted: number;
  percent: number | null;
  threshold: number | null;
  status: EligibilityStatus;
  reason: "NO_SESSIONS" | "NO_THRESHOLD" | null;
  subjects: SubjectAttendance[];
}

export interface HistoryEntry {
  sessionId: string;
  date: string;
  slot: number;
  subjectCode: string;
  subjectName: string;
  semester: number;
  status: AttendanceStatusValue;
}

export interface StudentAttendanceRecord {
  student: {
    id: string;
    name: string;
    institutionalId: string | null;
    department: string | null;
    program: string | null;
    admissionYear: number;
    section: string | null;
    currentSemester: number | null;
  };
  semesters: SemesterAttendance[];
  history: HistoryEntry[];
  corrections: (CorrectionView & { date: string; subjectCode: string })[];
}

export interface AttendanceFilters {
  dept?: string;
  program?: string;
  year?: number;
  section?: string;
  semester?: number;
  subject?: string;
  academicYear?: string;
  status?: EligibilityStatus;
}

export interface EligibilityRow {
  studentId: string;
  name: string;
  institutionalId: string | null;
  program: string | null;
  admissionYear: number;
  section: string | null;
  semester: number;
  subjectId: string | null;
  subjectCode: string | null;
  attended: number;
  conducted: number;
  percent: number | null;
  threshold: number | null;
  status: EligibilityStatus;
  reason: "NO_SESSIONS" | "NO_THRESHOLD" | null;
}

export interface EligibilityReport {
  rows: EligibilityRow[];
  counts: Record<EligibilityStatus, number>;
  total: number;
}

export interface AttendanceDashboard {
  studentsTracked: number;
  subjects: number;
  sessionsConducted: number;
  overallPercent: number | null;
  counts: Record<EligibilityStatus, number>;
  subjectStats: { subjectId: string; code: string; name: string; sessions: number; percent: number | null; below: number; evaluated: number }[];
  openSessions: number;
}

/** Context the actor may filter by, within their department scope. */
export interface AttendanceFilterOptions {
  structure: StructureTree;
  subjects: SubjectChoice[];
  academicYears: string[];
}

export interface ImportRowReport {
  /** Row number in the source file (the header is row 1). */
  row: number;
  studentId: string;
  subjectCode: string;
  date: string;
  status: "valid" | "invalid" | "duplicate";
  errors: string[];
  cells: Record<string, string>;
}

export interface ImportPreview {
  fileName: string;
  fileHash: string;
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  /** Sessions the import would create. */
  newSessions: number;
  blocking: string[];
  rows: ImportRowReport[];
}

export interface ImportOutcome {
  imported: number;
  skipped: number;
  sessionsCreated: number;
  sessionsSubmitted: number;
  preview: ImportPreview;
}

export interface ReportRow {
  group: string;
  students: number;
  attended: number;
  conducted: number;
  percent: number | null;
  eligible: number;
  below: number;
  notEvaluated: number;
}

export const toNumber = (v: { toString(): string } | number): number => (typeof v === "number" ? v : Number(v.toString()));

/** "YYYY-MM-DD" for a date-only value, independent of the server timezone. */
export const isoDate = (d: Date): string => d.toISOString().slice(0, 10);

/**
 * Where a scheduled class stands for attendance. Missed is any earlier class whose attendance was never submitted;
 * the institution has no stricter rule, so none is invented.
 */
export type ClassAttendanceState = "DONE" | "DRAFT" | "PENDING" | "MISSED" | "UPCOMING";

export const CLASS_STATE_LABELS: Record<ClassAttendanceState, string> = {
  DONE: "Attendance taken",
  DRAFT: "Draft saved",
  PENDING: "Waiting for attendance",
  MISSED: "Attendance missed",
  UPCOMING: "Not yet held",
};

/** One class on a teacher's timetable, with the state of its attendance. */
export interface TeacherClass {
  lectureId: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  programName: string;
  admissionYear: number;
  semester: number;
  academicYear: string;
  /** Students expected in the class; null when it cannot be worked out. */
  students: number | null;
  state: ClassAttendanceState;
  sessionId: string | null;
  present: number | null;
  absent: number | null;
}

/** One subject taught to one section: the teacher's unit of work. */
export interface MySection {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  programName: string;
  admissionYear: number;
  academicYear: string;
  students: number | null;
  /** Classes held so far (up to today) and how many have submitted attendance. */
  held: number;
  submitted: number;
  lastSubmitted: string | null;
}

export interface LectureAttendance {
  lecture: TeacherClass;
  roster: RosterEntry[];
  submitted: boolean;
  /** False once submitted, before the class date, or when the actor is not assigned. */
  canMark: boolean;
  /** True when the class is submitted and the teacher may still change it (each change is recorded). */
  canEdit: boolean;
  /** Why marking is unavailable, in words for the teacher. */
  note: string | null;
}

export interface HistoryRow {
  id: string;
  date: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  admissionYear: number;
  /** Students with a recorded status. */
  total: number;
  present: number;
  status: "OPEN" | "SUBMITTED";
}

export const formatClock = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  return `${((h + 11) % 12) + 1}:${String(minutes % 60).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
