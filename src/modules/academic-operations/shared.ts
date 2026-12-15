import type { GenerationReport, LectureTypeValue, SlotPatternValue } from "./engine";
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

export const HOLIDAY_KINDS = ["HOLIDAY", "VACATION", "NON_WORKING"] as const;
export type HolidayKindValue = (typeof HOLIDAY_KINDS)[number];
export const HOLIDAY_KIND_LABELS: Record<HolidayKindValue, string> = { HOLIDAY: "Holiday", VACATION: "Vacation", NON_WORKING: "Non-working day" };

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
} as const;
export type ChangeActionValue = keyof typeof CHANGE_ACTION_LABELS;

export const MAX_PLAN_SESSIONS = 300;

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
  slots: SlotView[];
  weekly: { weekday: number; slotId: string; slotNumber: number; pattern: SlotPatternValue }[];
  holidays: { id: string; name: string; kind: HolidayKindValue; startDate: string; endDate: string }[];
}

export interface CalendarSummary {
  id: string;
  departmentId: string;
  departmentName: string;
  academicYear: string;
  semester: number;
  startDate: string;
  endDate: string;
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
  upcoming: { id: string; date: string; startMinutes: number; type: LectureTypeValue; topic: string | null }[];
  attendance: AttendanceRisk | null;
}

export interface AttendanceRisk {
  evaluated: number;
  below: number;
  approaching: number;
  threshold: number | null;
}

export interface OverviewData {
  totals: {
    required: number;
    scheduled: number;
    completed: number;
    pending: number;
    extraCompleted: number;
    cancelled: number;
    onTrack: number;
    attention: number;
    critical: number;
    plans: number;
  };
  subjects: SubjectProgress[];
  weekly: WeekPoint[];
  recentChanges: ChangeView[];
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
  report: GenerationReport;
  entries: PreviewEntry[];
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
