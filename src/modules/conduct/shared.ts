import type {
  ConductActionKind,
  ConductCaseStatus,
  ConductDocumentKind,
  ConductEventAction,
  ConductFinding,
  ConductNoteKind,
  ConductRequestStatus,
} from "@/generated/prisma/enums";
import type { PersonRef, StudentRef } from "@/modules/mentoring";

export type { ConductActionKind, ConductCaseStatus, ConductDocumentKind, ConductEventAction, ConductFinding, ConductNoteKind, ConductRequestStatus };

export const MODULE = "conduct";
export const BUCKET = "conduct-documents" as const;
export const MAX_EVIDENCE_PER_CASE = 10;
export const MAX_RESPONSE_FILES = 3;

type Tone = "success" | "pending" | "warning" | "error" | "info" | "neutral";

/** In workflow order. Reported means an allegation only; CONFIRMED and the other findings exist only after a recorded decision. */
export const CASE_STATUSES = ["REPORTED", "UNDER_REVIEW", "AWAITING_RESPONSE", "RESPONSE_RECEIVED", "DECISION_PENDING", "CONFIRMED", "NOT_SUBSTANTIATED", "INCONCLUSIVE", "CLOSED"] as const satisfies readonly ConductCaseStatus[];
export const CASE_STATUS_LABELS: Record<ConductCaseStatus, string> = {
  REPORTED: "Reported (allegation)",
  UNDER_REVIEW: "Under review",
  AWAITING_RESPONSE: "Awaiting student response",
  RESPONSE_RECEIVED: "Response received",
  DECISION_PENDING: "Decision pending",
  CONFIRMED: "Confirmed",
  NOT_SUBSTANTIATED: "Not substantiated",
  INCONCLUSIVE: "Inconclusive",
  CLOSED: "Closed",
};
export const CASE_STATUS_BADGE: Record<ConductCaseStatus, Tone> = {
  REPORTED: "info",
  UNDER_REVIEW: "pending",
  AWAITING_RESPONSE: "warning",
  RESPONSE_RECEIVED: "pending",
  DECISION_PENDING: "pending",
  CONFIRMED: "error",
  NOT_SUBSTANTIATED: "success",
  INCONCLUSIVE: "neutral",
  CLOSED: "neutral",
};

/** Statuses in which the case is being worked on and no finding exists yet. */
export const OPEN_REVIEW_STATUSES = ["UNDER_REVIEW", "AWAITING_RESPONSE", "RESPONSE_RECEIVED", "DECISION_PENDING"] as const satisfies readonly ConductCaseStatus[];
/** Statuses that carry a recorded finding but are not yet closed. */
export const DECIDED_STATUSES = ["CONFIRMED", "NOT_SUBSTANTIATED", "INCONCLUSIVE"] as const satisfies readonly ConductCaseStatus[];
export const isDecidedStatus = (s: ConductCaseStatus) => (DECIDED_STATUSES as readonly string[]).includes(s);

export const FINDINGS = ["CONFIRMED", "NOT_SUBSTANTIATED", "INCONCLUSIVE"] as const satisfies readonly ConductFinding[];
export const FINDING_LABELS: Record<ConductFinding, string> = { CONFIRMED: "Confirmed", NOT_SUBSTANTIATED: "Not substantiated", INCONCLUSIVE: "Inconclusive" };
export const FINDING_BADGE: Record<ConductFinding, Tone> = { CONFIRMED: "error", NOT_SUBSTANTIATED: "success", INCONCLUSIVE: "neutral" };

export const ACTION_KINDS = ["FORMAL_WARNING", "OTHER_DISCIPLINARY_ACTION"] as const satisfies readonly ConductActionKind[];
export const ACTION_LABELS: Record<ConductActionKind, string> = { FORMAL_WARNING: "Formal warning", OTHER_DISCIPLINARY_ACTION: "Other disciplinary decision" };

export const NOTE_KINDS = ["REVIEW", "RESPONSE"] as const satisfies readonly ConductNoteKind[];
export const NOTE_LABELS: Record<ConductNoteKind, string> = { REVIEW: "Review note", RESPONSE: "Note on the student's response" };

export const REQUEST_STATUS_LABELS: Record<ConductRequestStatus, string> = { OPEN: "Awaiting response", RESPONDED: "Responded", CLOSED: "Closed without response" };

export const DOCUMENT_KINDS = ["EVIDENCE", "DECISION_DOCUMENT"] as const;
export const DOCUMENT_KIND_LABELS: Record<ConductDocumentKind, string> = { EVIDENCE: "Evidence", RESPONSE_ATTACHMENT: "Student response attachment", DECISION_DOCUMENT: "Decision or warning document" };

export const EVENT_LABELS: Record<ConductEventAction, string> = {
  REPORTED: "Incident reported",
  EDITED: "Report edited",
  REVIEWER_ASSIGNED: "Reviewer assigned",
  REVIEW_STARTED: "Review started",
  NOTE_ADDED: "Note added",
  RESPONSE_REQUESTED: "Student response requested",
  RESPONSE_SUBMITTED: "Student response submitted",
  MARKED_READY: "Marked ready for decision",
  DECISION_RECORDED: "Decision recorded",
  ACTION_RECORDED: "Formal action recorded",
  DECISION_COMMUNICATED: "Decision communicated to the student",
  CLOSED: "Case closed",
  DOCUMENT_ADDED: "Document added",
  DOCUMENT_REMOVED: "Document removed",
};

/** How much of a case the viewer may see. Students never use this; they have `StudentCaseView`. */
export type AccessLevel = "FULL" | "REPORTER";

export interface DocumentView {
  id: string;
  kind: ConductDocumentKind;
  /** Set for a student's response attachment. */
  responseId: string | null;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: PersonRef | null;
  sharedWithStudent: boolean;
  removedAt: Date | null;
  removedBy: PersonRef | null;
  /** Authenticated route; storage URLs are never returned. */
  href: string;
}

export interface CaseSummary {
  id: string;
  caseNumber: string;
  student: StudentRef;
  category: { id: string; name: string };
  title: string;
  incidentDate: Date;
  reportedAt: Date;
  reportedBy: PersonRef | null;
  reviewer: PersonRef | null;
  status: ConductCaseStatus;
  /** The current recorded finding, or null while the matter is only an allegation. */
  finding: ConductFinding | null;
  level: AccessLevel;
}

export interface RequestView {
  id: string;
  requestedAt: Date;
  requestedBy: PersonRef | null;
  deadline: Date | null;
  sharedSummary: string;
  status: ConductRequestStatus;
  closedAt: Date | null;
}

export interface ResponseView {
  id: string;
  requestId: string;
  body: string;
  isLate: boolean;
  submittedAt: Date;
  attachments: DocumentView[];
}

export interface NoteView {
  id: string;
  kind: ConductNoteKind;
  body: string;
  author: PersonRef | null;
  createdAt: Date;
}

export interface ActionView {
  id: string;
  decisionId: string;
  kind: ConductActionKind;
  description: string;
  effectiveDate: Date | null;
  recordedBy: PersonRef | null;
  recordedAt: Date;
}

export interface DecisionView {
  id: string;
  finding: ConductFinding;
  rationale: string;
  revisionReason: string | null;
  decidedBy: PersonRef | null;
  decidedAt: Date;
  communicatedAt: Date | null;
  communicatedBy: PersonRef | null;
  communicationText: string | null;
  /** The newest decision is the current one; earlier ones are history. */
  current: boolean;
}

export interface CasePermissions {
  editReport: boolean;
  review: boolean;
  decide: boolean;
  assign: boolean;
  uploadEvidence: boolean;
}

export interface CaseDetail extends CaseSummary {
  description: string;
  department: string | null;
  closedAt: Date | null;
  closedBy: PersonRef | null;
  closeRemarks: string | null;
  requests: RequestView[];
  responses: ResponseView[];
  notes: NoteView[];
  decisions: DecisionView[];
  actions: ActionView[];
  documents: DocumentView[];
  permissions: CasePermissions;
}

export interface HistoryEventView {
  id: string;
  action: ConductEventAction;
  fromStatus: ConductCaseStatus | null;
  toStatus: ConductCaseStatus | null;
  details: Record<string, unknown> | null;
  actor: PersonRef | null;
  createdAt: Date;
}

/** What a student is told about a matter: only what was explicitly shared with them. */
export interface StudentCaseView {
  id: string;
  caseNumber: string;
  stage: "RESPONSE_REQUESTED" | "RESPONSE_SUBMITTED" | "OUTCOME_COMMUNICATED";
  requests: (RequestView & { response: ResponseView | null })[];
  /** Staff evidence explicitly shared with the student. */
  evidence: DocumentView[];
  canRespond: boolean;
  openRequestId: string | null;
  outcome: {
    finding: ConductFinding;
    message: string | null;
    communicatedAt: Date;
    actions: { kind: ConductActionKind; description: string; effectiveDate: Date | null }[];
    documents: DocumentView[];
  } | null;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface ConductCapabilities {
  student: boolean;
  report: boolean;
  /** Any staff access to the case list (own reports, assigned cases or a department-wide grant). */
  cases: boolean;
  read: boolean;
  statistics: boolean;
  configure: boolean;
}

export interface CategoryView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface ConductOptions {
  categories: { id: string; name: string }[];
  departments: { id: string; name: string }[];
  batches: number[];
  years: number[];
}

export interface ReviewerOption {
  id: string;
  name: string;
  roles: string[];
}

export interface CountRow {
  key: string;
  label: string;
  count: number;
}

/** Aggregates only; no names, no allegation text, nothing identifiable. */
export interface ConductOverview {
  scopeLabel: string;
  totalReported: number;
  awaitingReview: number;
  underReview: number;
  confirmed: number;
  notSubstantiated: number;
  inconclusive: number;
  closed: number;
  byCategory: CountRow[];
  byYear: CountRow[];
}
