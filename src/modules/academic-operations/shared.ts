import type { Conflict, GenerationReport, LectureTypeValue, SlotPatternValue, UnscheduledReason } from "./engine";
import type { HealthStatus, ProgressSummary, WeekPoint } from "./calc";

export const MODULE = "academic-operations";

export const LECTURE_TYPES = ["THEORY", "PRACTICAL"] as const satisfies readonly LectureTypeValue[];
export const TYPE_LABELS: Record<LectureTypeValue, string> = { THEORY: "Theory", PRACTICAL: "Practical" };
export const TYPE_SHORT: Record<LectureTypeValue, string> = { THEORY: "T", PRACTICAL: "P" };

export const SLOT_PATTERNS = ["ANY", "THEORY", "PRACTICAL"] as const satisfies readonly SlotPatternValue[];
export const PATTERN_LABELS: Record<SlotPatternValue, string> = { ANY: "Any", THEORY: "Theory only", PRACTICAL: "Practical only" };

export const SLOT_KINDS = ["LECTURE", "BREAK", "LUNCH"] as const;
export type SlotKindValue = (typeof SLOT_KINDS)[number];
export const SLOT_KIND_LABELS: Record<SlotKindValue, string> = { LECTURE: "Lecture", BREAK: "Break", LUNCH: "Lunch" };

export const HOLIDAY_KINDS = ["HOLIDAY", "VACATION", "NON_WORKING", "SPECIAL_WORKING"] as const;
export type HolidayKindValue = (typeof HOLIDAY_KINDS)[number];
export const HOLIDAY_KIND_LABELS: Record<HolidayKindValue, string> = { HOLIDAY: "Holiday", VACATION: "Vacation", NON_WORKING: "Non-working day", SPECIAL_WORKING: "Special working day" };
/** Kinds that take a day away from teaching; SPECIAL_WORKING is the opposite. */
export const DAY_OFF_KINDS = ["HOLIDAY", "VACATION", "NON_WORKING"] as const satisfies readonly HolidayKindValue[];

export const CALENDAR_STATUSES = ["DRAFT", "ACTIVE", "LOCKED"] as const;
export type CalendarStatusValue = (typeof CALENDAR_STATUSES)[number];
export const CALENDAR_STATUS_LABELS: Record<CalendarStatusValue, string> = { DRAFT: "Draft", ACTIVE: "Active", LOCKED: "Locked" };

export const WEEKLY_MODES = ["INHERIT", "CUSTOM"] as const;
export type WeeklyModeValue = (typeof WEEKLY_MODES)[number];

export const ROOM_KINDS = ["CLASSROOM", "LAB"] as const;
export type RoomKindValue = (typeof ROOM_KINDS)[number];
export const ROOM_KIND_LABELS: Record<RoomKindValue, string> = { CLASSROOM: "Classroom", LAB: "Laboratory" };

export const LECTURE_STATUSES = ["SCHEDULED", "COMPLETED", "CANCELLED", "NOT_CONDUCTED"] as const;
export type LectureStatusValue = (typeof LECTURE_STATUSES)[number];
export const STATUS_LABELS: Record<LectureStatusValue, string> = {
  SCHEDULED: "Scheduled",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
  NOT_CONDUCTED: "Not conducted",
};

export const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

export const CANCEL_RESOLUTIONS = ["LEAVE", "PROPOSE", "SHIFT"] as const;
export type CancelResolution = (typeof CANCEL_RESOLUTIONS)[number];
export const CANCEL_RESOLUTION_LABELS: Record<CancelResolution, string> = {
  LEAVE: "Leave unscheduled for manual action",
  PROPOSE: "Propose a replacement slot",
  SHIFT: "Shift pending sessions only as far as needed",
};

export const CHANGE_ACTION_LABELS = {
  CREATED: "Created",
  RESCHEDULED: "Rescheduled",
  CANCELLED: "Cancelled",
  REASSIGNED: "Faculty changed",
  COMPLETED: "Completed",
  STATUS_CHANGED: "Status changed",
  CONVERTED: "Converted to required session",
  ISSUE_REPORTED: "Issue reported",
  RESTORED: "Restored",
  ROOM_CHANGED: "Room changed",
} as const;
export type ChangeActionValue = keyof typeof CHANGE_ACTION_LABELS;

export const MAX_PLAN_SESSIONS = 300;

/** Reasons the publish step and plan-faculty propagation write on the per-class rows they create. The Change History hides
 *  those rows because the publication / plan event already says it once. */
export const PUBLISHED_REASON_PREFIX = "Published in timetable";
export const PLAN_FACULTY_REASON = "Plan faculty changed";

// ---------------------------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------------------------

export interface RoomView {
  id: string;
  code: string;
  name: string;
  kind: RoomKindValue;
  departmentId: string | null;
  isActive: boolean;
}

export interface SlotView {
  id: string;
  number: number;
  label: string | null;
  kind: SlotKindValue;
  startMinutes: number;
  endMinutes: number;
}

export interface CalendarView {
  id: string;
  departmentId: string;
  departmentName: string;
  academicYear: string;
  semester: number;
  startDate: string;
  endDate: string;
  workingDays: number[];
  lectureMinutes: number;
  status: CalendarStatusValue;
  slots: SlotView[];
  weekly: { weekday: number; slotId: string; slotNumber: number; pattern: SlotPatternValue }[];
  holidays: { id: string; name: string; kind: HolidayKindValue; startDate: string; endDate: string; followsWeekday: number | null }[];
  /** Non-blocking findings, e.g. lecture slots whose length differs from the lecture duration. */
  warnings: string[];
}

export interface CalendarSummary {
  id: string;
  departmentId: string;
  departmentName: string;
  academicYear: string;
  semester: number;
  startDate: string;
  endDate: string;
  status: CalendarStatusValue;
  scheduledLectures: number;
}

export interface SectionDatesRow {
  sectionId: string;
  sectionName: string;
  programLabel: string;
  /** Effective dates: the override when set, otherwise the calendar default. */
  startDate: string;
  endDate: string;
  startOverride: string | null;
  endOverride: string | null;
  custom: boolean;
  /** CUSTOM when the section has its own weekly calendar; otherwise it follows the calendar's pattern. */
  weeklyMode: WeeklyModeValue;
}

export interface SectionDatesView {
  calendarId: string;
  defaultStartDate: string;
  defaultEndDate: string;
  sections: SectionDatesRow[];
  /** Active sections of the department that are not on this calendar yet. */
  available: { sectionId: string; label: string }[];
}

/** Lectures that would sit outside a section's new semester dates. They are never changed automatically. */
export interface DateImpact {
  scheduled: number;
  completed: number;
  sections: { sectionId: string; sectionName: string; scheduled: number; completed: number; earliest: string; latest: string }[];
  /** Why lectures are affected (calendar change impact only): CALENDAR dates / working days, HOLIDAY, PATTERN slot or pattern. */
  byKind?: Partial<Record<"CALENDAR" | "HOLIDAY" | "PATTERN", number>>;
  /** The first affected lectures, for review (calendar change impact only). */
  lectures?: { lectureId: string; sectionName: string; subjectCode: string; date: string; startMinutes: number; status: "SCHEDULED" | "COMPLETED"; reason: string }[];
}

/** A section's own weekly pattern, or the fact that it follows the department calendar. */
export interface SectionWeeklyView {
  calendarId: string;
  sectionId: string;
  sectionLabel: string;
  mode: WeeklyModeValue;
  /** The section's own cells when CUSTOM; empty when it inherits. */
  cells: { weekday: number; slotId: string; slotNumber: number; pattern: SlotPatternValue }[];
  /** The department calendar's pattern the section inherits (or could start from). */
  defaultCells: { weekday: number; slotId: string; slotNumber: number; pattern: SlotPatternValue }[];
  /** Lecture opportunities inside the section's semester dates with the pattern that applies now. */
  capacity: { theory: number; practical: number; any: number; total: number };
  /** Planned lectures of the section's plans for this calendar's year and semester. */
  required: { theory: number; practical: number };
  warnings: string[];
}

export interface ImportIssue {
  severity: "ERROR" | "WARNING";
  sheet: "Section" | "Slots" | "Weekly" | "File";
  /** 1-based worksheet row, when the problem belongs to one. */
  row?: number;
  message: string;
  /**
   * What the problem is about. CELLS problems are replaced when the coordinator submits corrected cells; IDENTITY (which
   * section, year and semester the file is for) and SLOTS (its slot definitions against the calendar) must be fixed in the file or the calendar.
   */
  scope?: "IDENTITY" | "SLOTS" | "CELLS";
}

export interface ImportCell { weekday: number; slotNumber: number; pattern: SlotPatternValue }

export interface CalendarImportPreview {
  importId: string;
  fileName: string;
  sectionId: string | null;
  sectionLabel: string | null;
  /** What the workbook says it is for. */
  declared: { academicYear: string | null; semester: number | null; program: string | null; admissionYear: number | null; section: string | null };
  slots: { number: number; start: string; end: string; matchesCalendar: boolean }[];
  cells: ImportCell[];
  issues: ImportIssue[];
  canCommit: boolean;
}

export interface SectionDatesResult {
  view: SectionDatesView;
  impact: DateImpact;
}

export interface PlannedSessionView {
  id: string;
  sequence: number;
  type: LectureTypeValue;
  topic: string;
  durationMinutes: number | null;
  /** The live lecture for this topic, if any. */
  lecture: { id: string; date: string; startMinutes: number; status: LectureStatusValue } | null;
}

export interface PlanSummary {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  programLabel: string;
  sectionId: string;
  sectionName: string;
  academicYear: string;
  semester: number;
  facultyId: string;
  facultyName: string;
  theoryRoomId: string | null;
  practicalRoomId: string | null;
  requiredTheory: number;
  requiredPractical: number;
  /** Planned sessions that have no live lecture. */
  unscheduled: number;
}

export interface PlanDetail extends PlanSummary {
  sessions: PlannedSessionView[];
  /** Present on the result of a plan update that carried a new faculty and asked to propagate it. */
  propagation?: { updated: number; overridden: number; clashing: number };
}

export interface FacultyImpactItem {
  lectureId: string;
  date: string;
  startMinutes: number;
  endMinutes: number;
  sequence: number | null;
  topic: string | null;
}

/**
 * What changing a plan's faculty would do to its future scheduled required lectures. Completed lectures are never
 * touched; lectures reassigned one by one stay with their faculty; lectures the new faculty cannot take stay too.
 */
export interface PlanFacultyImpact {
  planId: string;
  fromFacultyId: string;
  toFacultyId: string;
  toFacultyName: string;
  updatable: FacultyImpactItem[];
  overridden: FacultyImpactItem[];
  clashing: FacultyImpactItem[];
  completedUntouched: number;
}

export interface LectureView {
  id: string;
  kind: "BASELINE" | "EXTRA";
  plannedSessionId: string | null;
  planId: string | null;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  programLabel: string;
  sectionId: string;
  sectionName: string;
  semester: number;
  academicYear: string;
  facultyId: string;
  facultyName: string;
  type: LectureTypeValue;
  topic: string | null;
  sequence: number | null;
  date: string;
  slotId: string;
  startMinutes: number;
  endMinutes: number;
  roomId: string | null;
  roomLabel: string | null;
  status: LectureStatusValue;
  originalDate: string;
  rescheduleCount: number;
  extraReason: string | null;
  issueReport: string | null;
  completedAt: Date | null;
  actualDate: string | null;
  actualTopic: string | null;
  remarks: string | null;
  attendanceSessionId: string | null;
}

export interface LectureFilter {
  /** One lecture plan (a subject in a section). Narrows plan-based reports; scope is still applied first. */
  plan?: string;
  calendarId?: string;
  dept?: string;
  program?: string;
  year?: number;
  section?: string;
  semester?: number;
  academicYear?: string;
  subject?: string;
  faculty?: string;
  type?: LectureTypeValue;
  kind?: "BASELINE" | "EXTRA";
  status?: LectureStatusValue;
  from?: string;
  to?: string;
}

export interface ChangeView {
  id: string;
  sessionId: string;
  action: ChangeActionValue;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  type: LectureTypeValue;
  fromDate: string | null;
  fromStart: number | null;
  fromEnd: number | null;
  fromRoom: string | null;
  fromStatus: LectureStatusValue | null;
  toDate: string | null;
  toStart: number | null;
  toEnd: number | null;
  toRoom: string | null;
  toStatus: LectureStatusValue | null;
  fromFacultyName: string | null;
  toFacultyName: string | null;
  reason: string | null;
  actorLabel: string;
  createdAt: Date;
}

export interface FacultyUnavailabilityView {
  id: string;
  facultyId: string;
  facultyName: string;
  startDate: string;
  endDate: string;
  weekday: number | null;
  start: string | null;
  end: string | null;
  reason: string;
  createdAt: Date;
}

/** One line of the Change History: a lecture-level change or a schedule-level event, in one shape. */
export interface HistoryEntry {
  id: string;
  source: "LECTURE" | "SCHEDULE";
  at: Date;
  actorLabel: string;
  action: string;
  actionLabel: string;
  tone: "success" | "error" | "info" | "neutral";
  entity: string;
  before: string | null;
  after: string | null;
  reason: string | null;
}

export interface HistoryFilter {
  planIds?: string[];
  lectureId?: string;
}

export interface SubjectProgress {
  planId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  programLabel: string;
  sectionId: string;
  sectionName: string;
  semester: number;
  academicYear: string;
  facultyId: string;
  facultyName: string;
  progress: ProgressSummary;
  completionPercent: number | null;
  expectedPercent: number | null;
  health: { status: HealthStatus; behindPercent: number; reasons: string[] };
  attendance: AttendanceRisk | null;
  /** Required sessions that cannot fit in the remaining free slots. */
  capacityShortfall: number;
  timetable: TimetableState;
}

export interface AttendanceRisk {
  evaluated: number;
  below: number;
  approaching: number;
  threshold: number | null;
}

/** Whether a section's required lectures are all on the timetable, and if not, why. */
export type TimetableState = "COMPLETE" | "INCOMPLETE" | "INSUFFICIENT_CAPACITY" | "NO_PLAN";
export const TIMETABLE_STATE_LABELS: Record<TimetableState, string> = {
  COMPLETE: "Timetable complete",
  INCOMPLETE: "Incomplete timetable",
  INSUFFICIENT_CAPACITY: "Insufficient capacity",
  NO_PLAN: "No lecture plan",
};

/** One section in one semester: its subjects' required and extra counts added up, with schedule pace computed on the sums. */
export interface SectionProgress {
  sectionId: string;
  sectionName: string;
  programLabel: string;
  departmentId: string;
  academicYear: string;
  semester: number;
  plans: number;
  progress: ProgressSummary;
  completionPercent: number | null;
  expectedPercent: number | null;
  /** Schedule pace of the whole section, from the same formula as a subject's. */
  health: { status: HealthStatus; behindPercent: number; reasons: string[] };
  timetable: TimetableState;
  capacityShortfall: number;
  attendanceBelow: number;
  /** Subjects of the section by schedule pace. */
  subjectHealth: { onTrack: number; attention: number; critical: number };
}

/** One faculty member's lecture plans in the selection, added up. Schedule pace uses the same formula as a subject's. */
export interface FacultyProgress {
  facultyId: string;
  facultyName: string;
  plans: number;
  sections: number;
  progress: ProgressSummary;
  completionPercent: number | null;
  expectedPercent: number | null;
  health: { status: HealthStatus; behindPercent: number; reasons: string[] };
}

export type AttentionKind = "NO_PLAN" | "INCOMPLETE_TIMETABLE" | "CAPACITY" | "SCHEDULE_PACE" | "ATTENDANCE" | "UNMARKED";
export const ATTENTION_LABELS: Record<AttentionKind, string> = {
  NO_PLAN: "No lecture plan",
  INCOMPLETE_TIMETABLE: "Unscheduled required lectures",
  CAPACITY: "Capacity shortage",
  SCHEDULE_PACE: "Schedule pace below expectation",
  ATTENDANCE: "Attendance risk",
  UNMARKED: "Past classes not marked",
};

export interface AttentionItem {
  kind: AttentionKind;
  severity: "CRITICAL" | "ATTENTION";
  sectionId: string;
  sectionName: string;
  programLabel: string;
  subjectCode: string | null;
  message: string;
}

export interface OverviewData {
  totals: {
    required: number;
    scheduled: number;
    completed: number;
    pending: number;
    /** Required sessions with no live lecture. */
    unscheduled: number;
    extraScheduled: number;
    extraCompleted: number;
    /** Required lecture records that were cancelled or not conducted. */
    cancelled: number;
    /** Every class, required and extra, by status. */
    upcomingClasses: number;
    cancelledClasses: number;
    notConductedClasses: number;
    overdueUnmarked: number;
    onTrack: number;
    attention: number;
    critical: number;
    plans: number;
  };
  timetable: { sections: number; complete: number; incomplete: number; insufficientCapacity: number; noPlan: number };
  subjects: SubjectProgress[];
  sections: SectionProgress[];
  faculty: FacultyProgress[];
  attention: AttentionItem[];
  weekly: WeekPoint[];
  /** Attendance risk was worked out from a truncated attendance report, so some subjects may be missing from it. */
  attendanceTruncated: boolean;
}

export interface FilterOptions {
  departments: { id: string; name: string }[];
  programs: { id: string; departmentId: string; name: string }[];
  sections: { id: string; programId: string; departmentId: string; name: string; admissionYear: number; label: string }[];
  semesters: number[];
  subjects: { id: string; code: string; name: string; departmentId: string; semester: number }[];
  faculty: { id: string; name: string }[];
  academicYears: string[];
  rooms: RoomView[];
  calendars: CalendarSummary[];
}

export function formatTime(minutes: number): string {
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

export const timeRange = (start: number, end: number): string => `${formatTime(start)}–${formatTime(end)}`;

export const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
export const toDbDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
export const todayIso = (): string => isoDate(new Date());

// ---------------------------------------------------------------------------------------------
// Timetable generation and change previews
// ---------------------------------------------------------------------------------------------

export interface PreviewEntry {
  plannedSessionId: string;
  planId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  facultyId: string;
  facultyName: string;
  sequence: number;
  topic: string;
  type: LectureTypeValue;
  date: string;
  slotId: string;
  startMinutes: number;
  endMinutes: number;
  roomId: string | null;
}

export interface GenerationPreview {
  id: string;
  calendarId: string;
  version: number;
  status: "DRAFT" | "PUBLISHED" | "DISCARDED";
  createdAt: Date;
  /** Sections the draft is for; null for a department-wide draft. */
  sectionIds: string[] | null;
  /** The published generation this one revises, if it is a revision. */
  basedOnId: string | null;
  mode: "GENERATE" | "NEW_ONLY";
  report: GenerationReport;
  entries: PreviewEntry[];
}

export interface ReadinessIssue {
  severity: "BLOCKER" | "WARNING";
  code: string;
  message: string;
  sectionId?: string;
  planId?: string;
}

export interface ReadinessPlanRow {
  planId: string;
  sectionId: string;
  subjectCode: string;
  subjectName: string;
  facultyId: string;
  facultyName: string;
  required: { theory: number; practical: number };
  scheduled: number;
  remaining: { theory: number; practical: number };
  /** What the dry run places / cannot place. Exact when there are no blockers. */
  expectedPlaced: number;
  expectedUnscheduled: number;
}

export interface ReadinessSectionRow {
  sectionId: string;
  label: string;
  weeklyMode: WeeklyModeValue;
  assignedSubjects: number;
  plans: number;
  remaining: number;
  /** Lecture opportunities inside the section's semester dates, before any booking. */
  instances: { theory: number; practical: number; any: number; total: number };
  /** Opportunities still free for the section after the bookings that exist, pooled over all its subjects. */
  free: { theory: number; practical: number; any: number; total: number };
  /** Estimated lectures that cannot fit (pooled over the section's subjects and each faculty member). The dry run is exact. */
  estimatedShortfall: number;
  expectedPlaced: number;
  expectedUnscheduled: number;
}

export interface ReadinessUnscheduled {
  planId: string;
  sectionId: string;
  subjectCode: string;
  sequence: number;
  type: LectureTypeValue;
  reason: UnscheduledReason;
  cause: string | null;
  message: string;
  detail: string | null;
}

/** Whether a calendar and its sections can be generated now, with a dry run of the real engine as the forecast. */
export interface Readiness {
  calendarId: string;
  calendarLabel: string;
  status: CalendarStatusValue;
  /** True when there are no blockers. Warnings never block. */
  ready: boolean;
  scope: { sectionIds: string[] | null };
  options: { softPreferences: boolean };
  totals: { assignedSubjects: number; plans: number; required: number; scheduled: number; remaining: number; availableInstances: number; expectedPlaced: number; expectedUnscheduled: number };
  blockers: ReadinessIssue[];
  warnings: ReadinessIssue[];
  sections: ReadinessSectionRow[];
  plans: ReadinessPlanRow[];
  unscheduled: ReadinessUnscheduled[];
  soft: { violations: number; relaxed: boolean } | null;
}

export interface ChangeProposal {
  plannedSessionId: string;
  kind: "NEW" | "MOVED";
  subjectCode: string;
  sequence: number;
  topic: string;
  type: LectureTypeValue;
  from: { date: string; startMinutes: number; endMinutes: number } | null;
  to: { date: string; slotId: string; startMinutes: number; endMinutes: number; roomId: string | null };
}

export interface ChangePreview {
  proposals: ChangeProposal[];
  unplaced: { plannedSessionId: string; sequence: number; message: string }[];
  shifted: number;
}

/** What publishing a draft would do right now, computed with the same validation publishing applies. */
export interface PublishPreview {
  generationId: string;
  version: number;
  /** Required lectures that would be created. Existing, completed and cancelled lectures are never touched. */
  lectures: number;
  bySection: { sectionId: string; sectionName: string; lectures: number }[];
  bySubject: { planId: string; subjectCode: string; sectionName: string; lectures: number; first: string; last: string }[];
  /** Planned sessions that stay unscheduled, including ones removed from the draft. Publishing needs acknowledgement. */
  unscheduled: { plannedSessionId: string; subjectLabel: string; sequence: number; type: LectureTypeValue; reason: UnscheduledReason; detail: string }[];
  /** Planned sessions that have since received a lecture. */
  taken: number;
  /** Entries whose date has passed. */
  past: number;
  conflicts: Conflict[];
  canPublish: boolean;
  requiresAcknowledgement: boolean;
}

export const HISTORY_CATEGORIES = ["timetable", "classes", "faculty_room", "calendar", "plans", "syllabus"] as const;
export type HistoryCategory = (typeof HISTORY_CATEGORIES)[number];
export const HISTORY_CATEGORY_LABELS: Record<HistoryCategory, string> = {
  timetable: "Timetable generation and publication",
  classes: "Classes: added, rescheduled, cancelled, restored, completed",
  faculty_room: "Faculty and room changes",
  calendar: "Calendars, section dates and imports",
  plans: "Lecture plans",
  syllabus: "Syllabus and teaching progress",
};

