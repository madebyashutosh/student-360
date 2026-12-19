import type {
  AchievementCategory,
  AchievementLevel,
  AchievementSource,
  EventCategory,
  EventDocumentKind,
  EventParticipationMode,
  ParticipationRole,
  VerificationAction,
  VerificationStatus,
} from "@/generated/prisma/enums";

export type {
  AchievementCategory,
  AchievementLevel,
  AchievementSource,
  EventCategory,
  EventDocumentKind,
  EventParticipationMode,
  ParticipationRole,
  VerificationAction,
  VerificationStatus,
};

export const MODULE = "events";

export type EventStatus = "UPCOMING" | "ONGOING" | "COMPLETED" | "CANCELLED";
type Tone = "success" | "pending" | "warning" | "error" | "info" | "neutral";

export const EVENT_CATEGORIES = ["HACKATHON", "TECHNICAL_COMPETITION", "CULTURAL", "SPORTS", "WORKSHOP_SEMINAR", "INSTITUTIONAL", "CLUB", "OTHER"] as const satisfies readonly EventCategory[];
export const EVENT_CATEGORY_LABELS: Record<EventCategory, string> = {
  HACKATHON: "Hackathon",
  TECHNICAL_COMPETITION: "Technical competition",
  CULTURAL: "Cultural event",
  SPORTS: "Sports event",
  WORKSHOP_SEMINAR: "Workshop / seminar",
  INSTITUTIONAL: "Institutional activity",
  CLUB: "Club event",
  OTHER: "Other competition or event",
};

export const EVENT_STATUSES = ["UPCOMING", "ONGOING", "COMPLETED", "CANCELLED"] as const satisfies readonly EventStatus[];
export const EVENT_STATUS_LABELS: Record<EventStatus, string> = { UPCOMING: "Upcoming", ONGOING: "Ongoing", COMPLETED: "Completed", CANCELLED: "Cancelled" };
export const EVENT_STATUS_BADGE: Record<EventStatus, Tone> = { UPCOMING: "info", ONGOING: "pending", COMPLETED: "success", CANCELLED: "neutral" };

export const PARTICIPATION_MODES = ["INDIVIDUAL", "TEAM", "INDIVIDUAL_OR_TEAM"] as const satisfies readonly EventParticipationMode[];
export const PARTICIPATION_MODE_LABELS: Record<EventParticipationMode, string> = {
  INDIVIDUAL: "Individual",
  TEAM: "Team",
  INDIVIDUAL_OR_TEAM: "Individual or team",
};

export const PARTICIPATION_ROLES = ["INDIVIDUAL", "TEAM_MEMBER", "VOLUNTEER", "ORGANIZER", "REPRESENTATIVE"] as const satisfies readonly ParticipationRole[];
export const PARTICIPATION_ROLE_LABELS: Record<ParticipationRole, string> = {
  INDIVIDUAL: "Individual participant",
  TEAM_MEMBER: "Team participant",
  VOLUNTEER: "Volunteer",
  ORGANIZER: "Organizer",
  REPRESENTATIVE: "Representative",
};

export const ACHIEVEMENT_CATEGORIES = ["ACADEMIC", "HACKATHON", "TECHNICAL", "SPORTS", "CULTURAL", "LEADERSHIP", "INSTITUTIONAL_AWARD", "CONTRIBUTION", "CERTIFICATION", "OTHER"] as const satisfies readonly AchievementCategory[];
export const ACHIEVEMENT_CATEGORY_LABELS: Record<AchievementCategory, string> = {
  ACADEMIC: "Academic excellence",
  HACKATHON: "Hackathon",
  TECHNICAL: "Technical competition",
  SPORTS: "Sports",
  CULTURAL: "Cultural",
  LEADERSHIP: "Leadership",
  INSTITUTIONAL_AWARD: "Institutional award",
  CONTRIBUTION: "Outstanding contribution",
  CERTIFICATION: "Certification",
  OTHER: "Other",
};

export const ACHIEVEMENT_LEVELS = ["INSTITUTIONAL", "INTER_COLLEGE", "STATE", "NATIONAL", "INTERNATIONAL"] as const satisfies readonly AchievementLevel[];
export const ACHIEVEMENT_LEVEL_LABELS: Record<AchievementLevel, string> = {
  INSTITUTIONAL: "Institutional",
  INTER_COLLEGE: "Inter-college",
  STATE: "State",
  NATIONAL: "National",
  INTERNATIONAL: "International",
};

export const VERIFICATION_STATUSES = ["PENDING_VERIFICATION", "UNDER_REVIEW", "CORRECTION_REQUESTED", "APPROVED", "REJECTED"] as const satisfies readonly VerificationStatus[];
export const VERIFICATION_STATUS_LABELS: Record<VerificationStatus, string> = {
  PENDING_VERIFICATION: "Pending verification",
  UNDER_REVIEW: "Under review",
  CORRECTION_REQUESTED: "Correction requested",
  APPROVED: "Approved",
  REJECTED: "Rejected",
};
export const VERIFICATION_STATUS_BADGE: Record<VerificationStatus, Tone> = {
  PENDING_VERIFICATION: "pending",
  UNDER_REVIEW: "info",
  CORRECTION_REQUESTED: "warning",
  APPROVED: "success",
  REJECTED: "error",
};

export const VERIFICATION_ACTION_LABELS: Record<VerificationAction, string> = {
  SUBMITTED: "Submitted by student",
  CREATED_BY_STAFF: "Recorded by staff",
  EDITED: "Edited",
  RESUBMITTED: "Resubmitted after correction",
  REOPENED: "Approved record edited, sent for re-verification",
  REVIEW_STARTED: "Review started",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CORRECTION_REQUESTED: "Correction requested",
};

export const DOCUMENT_KINDS = ["CERTIFICATE", "PARTICIPATION_CERTIFICATE", "AWARD_DOCUMENT", "PHOTO", "OTHER"] as const satisfies readonly EventDocumentKind[];
export const DOCUMENT_KIND_LABELS: Record<EventDocumentKind, string> = {
  CERTIFICATE: "Achievement certificate",
  PARTICIPATION_CERTIFICATE: "Participation certificate",
  AWARD_DOCUMENT: "Award document",
  PHOTO: "Event photograph",
  OTHER: "Other supporting document",
};

/** Active documents allowed per record. */
export const MAX_DOCUMENTS_PER_RECORD = 10;

export type ReviewDecision = "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "START_REVIEW";
export const REVIEW_DECISIONS = ["APPROVE", "REJECT", "REQUEST_CORRECTION", "START_REVIEW"] as const satisfies readonly ReviewDecision[];

/** Calendar date (UTC midnight) of `now`, the unit event dates are compared in. */
export const todayUtc = (now: Date = new Date()): Date => new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));

/** Cancellation wins; otherwise the dates decide. Status is never stored, so it cannot drift. */
export function eventStatus(e: { startDate: Date; endDate: Date; cancelledAt: Date | null }, today: Date = todayUtc()): EventStatus {
  if (e.cancelledAt) return "CANCELLED";
  if (e.startDate.getTime() > today.getTime()) return "UPCOMING";
  if (e.endDate.getTime() >= today.getTime()) return "ONGOING";
  return "COMPLETED";
}

/** Academic years run July to June and are written `2025-26`. */
export function academicYearOf(date: Date): string {
  const start = date.getUTCMonth() >= 6 ? date.getUTCFullYear() : date.getUTCFullYear() - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

/** `[from, to)` UTC range covered by an academic year string, or null when it is not a valid `YYYY-YY`. */
export function academicYearRange(year: string): { gte: Date; lt: Date } | null {
  const m = /^(\d{4})-(\d{2})$/.exec(year);
  if (!m) return null;
  const start = Number(m[1]);
  if ((start + 1) % 100 !== Number(m[2])) return null;
  return { gte: new Date(Date.UTC(start, 6, 1)), lt: new Date(Date.UTC(start + 1, 6, 1)) };
}

/** The most recent `count` academic years up to and including the current one, newest first. */
export const recentAcademicYears = (count = 6, now: Date = new Date()): string[] => {
  const current = Number(academicYearOf(todayUtc(now)).slice(0, 4));
  return Array.from({ length: count }, (_, i) => `${current - i}-${String((current - i + 1) % 100).padStart(2, "0")}`);
};

/** Statuses a submitted record waits in for a reviewer. */
export const OPEN_REVIEW_STATUSES = ["PENDING_VERIFICATION", "UNDER_REVIEW"] as const satisfies readonly VerificationStatus[];
/** Statuses in which a record may be edited. */
export const EDITABLE_STATUSES = ["PENDING_VERIFICATION", "CORRECTION_REQUESTED", "APPROVED"] as const satisfies readonly VerificationStatus[];

const DECISION_TARGET: Record<Exclude<ReviewDecision, "START_REVIEW">, VerificationStatus> = {
  APPROVE: "APPROVED",
  REJECT: "REJECTED",
  REQUEST_CORRECTION: "CORRECTION_REQUESTED",
};

export interface Transition {
  to: VerificationStatus;
  action: VerificationAction;
}

/**
 * The one place a verification decision is turned into a state change. Only records waiting for review can be
 * decided; approved, rejected and correction-requested records are closed to reviewers until they change.
 * Returns null when the decision is not allowed from `from`.
 */
export function decide(from: VerificationStatus, decision: ReviewDecision): Transition | null {
  if (decision === "START_REVIEW") return from === "PENDING_VERIFICATION" ? { to: "UNDER_REVIEW", action: "REVIEW_STARTED" } : null;
  if (from !== "PENDING_VERIFICATION" && from !== "UNDER_REVIEW") return null;
  return { to: DECISION_TARGET[decision], action: decision === "APPROVE" ? "APPROVED" : decision === "REJECT" ? "REJECTED" : "CORRECTION_REQUESTED" };
}

/**
 * What an edit does to a record's status. Correction-requested records go back to review, approved ones are
 * reopened so a change never silently alters verified data, and a pending record simply stays pending.
 * Records under review or rejected cannot be edited.
 */
export function afterEdit(from: VerificationStatus): Transition | null {
  switch (from) {
    case "CORRECTION_REQUESTED":
      return { to: "PENDING_VERIFICATION", action: "RESUBMITTED" };
    case "APPROVED":
      return { to: "PENDING_VERIFICATION", action: "REOPENED" };
    case "PENDING_VERIFICATION":
      return { to: "PENDING_VERIFICATION", action: "EDITED" };
    default:
      return null;
  }
}

/** A reviewer may not decide on a record they created or last edited. */
export const isOwnRecord = (userId: string, r: { createdById: string; updatedById: string | null }) => r.createdById === userId || r.updatedById === userId;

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

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface DocumentView {
  id: string;
  kind: EventDocumentKind;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: PersonRef | null;
  removedAt: Date | null;
  removedBy: PersonRef | null;
  /** Authenticated route; it authorizes on every request and redirects to a short-lived signed URL. */
  href: string;
}

export interface EventView {
  id: string;
  name: string;
  category: EventCategory;
  description: string | null;
  organizer: string;
  startDate: Date;
  endDate: Date;
  venue: string | null;
  participationMode: EventParticipationMode;
  status: EventStatus;
  cancelReason: string | null;
  cancelledAt: Date | null;
  participants: number;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
  documents: DocumentView[];
}

export interface ParticipationView {
  id: string;
  event: { id: string; name: string; category: EventCategory; startDate: Date; endDate: Date; status: EventStatus };
  student: StudentRef;
  role: ParticipationRole;
  participationDate: Date;
  teamName: string | null;
  teamMembers: string[];
  result: string | null;
  position: string | null;
  verificationStatus: VerificationStatus;
  createdBy: PersonRef | null;
  createdAt: Date;
  documents: DocumentView[];
  documentCount: number;
}

export interface VerificationEventView {
  id: string;
  action: VerificationAction;
  fromStatus: VerificationStatus | null;
  toStatus: VerificationStatus;
  remarks: string | null;
  actor: PersonRef | null;
  createdAt: Date;
}

export interface AchievementView {
  id: string;
  student: StudentRef;
  title: string;
  category: AchievementCategory;
  description: string | null;
  eventId: string | null;
  eventName: string | null;
  organizer: string | null;
  achievementDate: Date;
  academicYear: string;
  level: AchievementLevel;
  position: string | null;
  awardDetails: string | null;
  isTeam: boolean;
  teamMembers: string[];
  links: string[];
  source: AchievementSource;
  status: VerificationStatus;
  version: number;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedAt: Date;
  reviewedBy: PersonRef | null;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  documentCount: number;
  documents: DocumentView[];
  canEdit: boolean;
  /** Why the viewer cannot decide on this record even though they may review others. Null when they can. */
  reviewBlockedReason: string | null;
  canReview: boolean;
}

export interface RevisionView {
  id: string;
  version: number;
  createdAt: Date;
  changedBy: PersonRef | null;
  snapshot: Record<string, unknown>;
}

export type TimelineKind = "ACHIEVEMENT" | "PARTICIPATION";

export interface TimelineItem {
  id: string;
  kind: TimelineKind;
  at: Date;
  title: string;
  detail: string | null;
  category: string;
  level: AchievementLevel | null;
  status: VerificationStatus;
  href: string | null;
}

export interface StudentEventsSummary {
  totalAchievements: number;
  eventsParticipated: number;
  awardsAndRecognitions: number;
  hackathonsAndCompetitions: number;
  certificates: number;
  approvedRecords: number;
  /** Null unless the viewer is authorized to see unverified records. */
  pendingVerification: number | null;
}

export interface StudentEventsView {
  summary: StudentEventsSummary;
  timeline: TimelineItem[];
  achievements: AchievementView[];
  participations: ParticipationView[];
  /** Whether unverified records (and the status filter) are visible to this viewer. */
  seesUnverified: boolean;
  canRecord: boolean;
  academicYears: string[];
}

export interface CountRow {
  key: string;
  label: string;
  participations: number;
  achievements: number;
  students: number;
}

export interface TopStudentRow {
  student: StudentRef;
  verifiedAchievements: number;
  participations: number;
}

export interface EventsDashboard {
  scopeLabel: string;
  eventsConducted: number;
  upcomingEvents: number;
  participationRecords: number;
  verifiedAchievements: number;
  pendingVerifications: number | null;
  awardsAndRecognitions: number;
  byDepartment: CountRow[];
  byBatch: CountRow[];
  byCategory: { key: string; label: string; count: number }[];
  topStudents: TopStudentRow[];
}

export interface EventsOptions {
  departments: { id: string; name: string }[];
  batches: number[];
  academicYears: string[];
}

/** What the viewer may do in the module; drives navigation and page affordances (never authorization itself). */
export interface EventsCapabilities {
  student: boolean;
  read: boolean;
  manageEvents: boolean;
  record: boolean;
  verify: boolean;
}

/** Awards and recognitions are the achievement categories that denote an award rather than an activity. */
export const AWARD_CATEGORIES = ["INSTITUTIONAL_AWARD", "ACADEMIC", "LEADERSHIP", "CONTRIBUTION"] as const satisfies readonly AchievementCategory[];
export const COMPETITION_CATEGORIES = ["HACKATHON", "TECHNICAL"] as const satisfies readonly AchievementCategory[];
