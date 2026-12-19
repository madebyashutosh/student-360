import type {
  FollowUpStatus,
  InterventionCategory,
  InterventionPriority,
  InterventionStatus,
  MeetingType,
} from "@/generated/prisma/enums";

export type { FollowUpStatus, InterventionCategory, InterventionPriority, InterventionStatus, MeetingType };

export const MODULE = "mentoring";

export const MEETING_TYPES = ["IN_PERSON", "ONLINE", "PHONE", "OTHER"] as const satisfies readonly MeetingType[];
export const MEETING_TYPE_LABELS: Record<MeetingType, string> = {
  IN_PERSON: "In person",
  ONLINE: "Online",
  PHONE: "Phone",
  OTHER: "Other",
};

export const INTERVENTION_CATEGORIES = ["ACADEMIC", "ATTENDANCE", "PERSONAL", "CAREER", "WELFARE", "OTHER"] as const satisfies readonly InterventionCategory[];
export const CATEGORY_LABELS: Record<InterventionCategory, string> = {
  ACADEMIC: "Academic support",
  ATTENDANCE: "Attendance-related support",
  PERSONAL: "Personal support",
  CAREER: "Career guidance",
  WELFARE: "General student welfare",
  OTHER: "Other institutional support",
};

export const INTERVENTION_PRIORITIES = ["LOW", "MEDIUM", "HIGH"] as const satisfies readonly InterventionPriority[];
export const PRIORITY_LABELS: Record<InterventionPriority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
export const PRIORITY_BADGE: Record<InterventionPriority, "neutral" | "warning" | "error"> = { LOW: "neutral", MEDIUM: "warning", HIGH: "error" };

export const INTERVENTION_STATUSES = ["OPEN", "IN_PROGRESS", "FOLLOW_UP_REQUIRED", "RESOLVED", "CLOSED"] as const satisfies readonly InterventionStatus[];
export const STATUS_LABELS: Record<InterventionStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  FOLLOW_UP_REQUIRED: "Follow-up required",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};
export const STATUS_BADGE: Record<InterventionStatus, "info" | "pending" | "warning" | "success" | "neutral"> = {
  OPEN: "info",
  IN_PROGRESS: "pending",
  FOLLOW_UP_REQUIRED: "warning",
  RESOLVED: "success",
  CLOSED: "neutral",
};
/** Statuses that count as still needing attention. */
export const ACTIVE_INTERVENTION_STATUSES = ["OPEN", "IN_PROGRESS", "FOLLOW_UP_REQUIRED"] as const satisfies readonly InterventionStatus[];
export const isInterventionActive = (s: InterventionStatus) => (ACTIVE_INTERVENTION_STATUSES as readonly string[]).includes(s);

export const FOLLOW_UP_STATUS_LABELS: Record<FollowUpStatus, string> = { PENDING: "Pending", COMPLETED: "Completed", CANCELLED: "Cancelled" };

export type FollowUpState = "OVERDUE" | "DUE_SOON" | "UPCOMING" | "COMPLETED" | "CANCELLED";
export const FOLLOW_UP_STATE_LABELS: Record<FollowUpState, string> = {
  OVERDUE: "Overdue",
  DUE_SOON: "Due soon",
  UPCOMING: "Upcoming",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};
export const FOLLOW_UP_STATE_BADGE: Record<FollowUpState, "error" | "warning" | "info" | "success" | "neutral"> = {
  OVERDUE: "error",
  DUE_SOON: "warning",
  UPCOMING: "info",
  COMPLETED: "success",
  CANCELLED: "neutral",
};

/** Follow-ups due within this many days are flagged "due soon". */
export const DUE_SOON_DAYS = 3;
const DAY_MS = 86_400_000;

/** Calendar date (UTC midnight) of `now`, the unit all follow-up due dates are compared in. */
export const todayUtc = (now: Date = new Date()): Date => new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

/** Pending follow-ups before today are overdue; completed and cancelled ones are never overdue. */
export function followUpState(f: { status: FollowUpStatus; dueDate: Date }, today: Date = todayUtc()): FollowUpState {
  if (f.status === "COMPLETED") return "COMPLETED";
  if (f.status === "CANCELLED") return "CANCELLED";
  const days = Math.round((f.dueDate.getTime() - today.getTime()) / DAY_MS);
  return days < 0 ? "OVERDUE" : days <= DUE_SOON_DAYS ? "DUE_SOON" : "UPCOMING";
}

export interface PersonRef {
  id: string;
  name: string;
}

export interface StudentRef {
  id: string;
  name: string;
  institutionalId: string | null;
  department: string | null;
  admissionYear: number;
  semester: number | null;
}

export interface AssignmentView {
  id: string;
  student: StudentRef;
  mentor: PersonRef;
  assignedAt: Date;
  assignedBy: PersonRef | null;
  reason: string | null;
  endedAt: Date | null;
  endedBy: PersonRef | null;
  endReason: string | null;
  active: boolean;
}

export interface SessionView {
  id: string;
  student: StudentRef;
  mentor: PersonRef;
  meetingDate: Date;
  meetingType: MeetingType;
  summary: string;
  academicObservations: string | null;
  generalObservations: string | null;
  supportNeeds: string | null;
  nextSteps: string | null;
  /** Null when absent or when the viewer is not cleared for confidential notes. */
  confidentialNotes: string | null;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
  revisions: number;
}

export interface InterventionView {
  id: string;
  student: StudentRef;
  category: InterventionCategory;
  reason: string;
  description: string;
  actionPlan: string | null;
  responsible: PersonRef;
  priority: InterventionPriority;
  status: InterventionStatus;
  expectedFollowUpOn: Date | null;
  resolutionNotes: string | null;
  confidentialNotes: string | null;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
}

export interface InterventionEventView {
  id: string;
  type: "CREATED" | "STATUS_CHANGED" | "UPDATED";
  fromStatus: InterventionStatus | null;
  toStatus: InterventionStatus | null;
  note: string | null;
  actor: PersonRef | null;
  createdAt: Date;
}

export interface FollowUpView {
  id: string;
  student: StudentRef;
  dueDate: Date;
  note: string;
  status: FollowUpStatus;
  state: FollowUpState;
  assignedTo: PersonRef;
  completedAt: Date | null;
  completionNotes: string | null;
  sessionId: string | null;
  interventionId: string | null;
  createdAt: Date;
}

export type TimelineKind =
  | "ASSIGNED"
  | "ASSIGNMENT_ENDED"
  | "SESSION"
  | "INTERVENTION_OPENED"
  | "INTERVENTION_STATUS"
  | "FOLLOW_UP_SET"
  | "FOLLOW_UP_DONE";

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  at: Date;
  title: string;
  detail: string | null;
  actor: string | null;
}

/** What a student's profile shows. Notes never appear here; `confidentialVisible` says whether the detail views include them. */
export interface StudentMentoringView {
  currentMentor: (PersonRef & { since: Date }) | null;
  assignments: AssignmentView[];
  sessionCount: number;
  latestSession: { id: string; meetingDate: Date; meetingType: MeetingType; mentor: string } | null;
  openInterventions: InterventionView[];
  upcomingFollowUps: FollowUpView[];
  overdueFollowUps: number;
  timeline: TimelineItem[];
  sessions: SessionView[];
  confidentialVisible: boolean;
  canWrite: boolean;
  canRefer: boolean;
  canAssign: boolean;
}

export interface MentoringStudentRow {
  student: StudentRef;
  mentor: PersonRef | null;
  sessions: number;
  latestSessionOn: Date | null;
  pendingFollowUps: number;
  overdueFollowUps: number;
  openInterventions: number;
  highPriorityInterventions: number;
  needsAttention: boolean;
}

export interface BreakdownRow {
  key: string;
  label: string;
  students: number;
  withMentor: number;
  openInterventions: number;
  overdueFollowUps: number;
}

export interface MentoringDashboard {
  scopeLabel: string;
  studentsInScope: number;
  studentsWithMentor: number;
  studentsWithoutMentor: number;
  activeMentors: number;
  totalSessions: number;
  studentsWithOpenInterventions: number;
  pendingFollowUps: number;
  overdueFollowUps: number;
  resolvedInterventions: number;
  byDepartment: BreakdownRow[];
  byBatch: BreakdownRow[];
}

export interface MentoringOptions {
  mentors: (PersonRef & { activeStudents: number })[];
  responsible: PersonRef[];
  departments: { id: string; name: string }[];
  batches: number[];
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}
