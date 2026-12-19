import type { PlacementEventAction, PlacementStatus, PlacementVerificationStatus } from "@/generated/prisma/enums";
import type { PersonRef, StudentRef } from "@/modules/mentoring";

export type { PlacementEventAction, PlacementStatus, PlacementVerificationStatus };

export const MODULE = "placements";
export const BUCKET = "placement-documents" as const;
export const MAX_DOCUMENTS_PER_RECORD = 5;

type Tone = "success" | "pending" | "warning" | "error" | "info" | "neutral";

export const PLACEMENT_STATUSES = ["OFFERED", "ACCEPTED", "JOINED", "DECLINED", "WITHDRAWN"] as const satisfies readonly PlacementStatus[];
export const PLACEMENT_STATUS_LABELS: Record<PlacementStatus, string> = { OFFERED: "Offered", ACCEPTED: "Accepted", JOINED: "Joined", DECLINED: "Declined", WITHDRAWN: "Withdrawn" };
export const PLACEMENT_STATUS_BADGE: Record<PlacementStatus, Tone> = { OFFERED: "info", ACCEPTED: "pending", JOINED: "success", DECLINED: "neutral", WITHDRAWN: "neutral" };

export const VERIFICATION_STATUSES = ["PENDING", "VERIFIED", "REJECTED", "CORRECTION_REQUESTED"] as const satisfies readonly PlacementVerificationStatus[];
export const VERIFICATION_LABELS: Record<PlacementVerificationStatus, string> = { PENDING: "Pending", VERIFIED: "Verified", REJECTED: "Rejected", CORRECTION_REQUESTED: "Correction requested" };
export const VERIFICATION_BADGE: Record<PlacementVerificationStatus, Tone> = { PENDING: "pending", VERIFIED: "success", REJECTED: "error", CORRECTION_REQUESTED: "warning" };

export const EVENT_ACTION_LABELS: Record<PlacementEventAction, string> = {
  CREATED: "Record created",
  EDITED: "Record edited",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  CORRECTION_REQUESTED: "Correction requested",
  DOCUMENT_ADDED: "Document added",
  DOCUMENT_REMOVED: "Document removed",
};

export const REVIEW_DECISIONS = ["VERIFY", "REJECT", "REQUEST_CORRECTION"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

const DECISION_TARGET: Record<ReviewDecision, { to: PlacementVerificationStatus; action: PlacementEventAction }> = {
  VERIFY: { to: "VERIFIED", action: "VERIFIED" },
  REJECT: { to: "REJECTED", action: "REJECTED" },
  REQUEST_CORRECTION: { to: "CORRECTION_REQUESTED", action: "CORRECTION_REQUESTED" },
};

/**
 * Review transitions. A pending record can receive any decision; a verified one can be withdrawn from verification
 * (rejected or sent back for correction). Rejected and correction-requested records change only by being edited,
 * which returns them to pending.
 */
export function decide(from: PlacementVerificationStatus, decision: ReviewDecision): { to: PlacementVerificationStatus; action: PlacementEventAction } | null {
  const target = DECISION_TARGET[decision];
  if (from === "PENDING") return target;
  if (from === "VERIFIED" && decision !== "VERIFY") return target;
  return null;
}

/** Offers the student still holds. Declined and withdrawn offers, and rejected records, do not make a student "placed". */
export const PLACED_STATUSES = ["OFFERED", "ACCEPTED", "JOINED"] as const satisfies readonly PlacementStatus[];
export const isPlacedRecord = (r: { status: PlacementStatus; verificationStatus: PlacementVerificationStatus }) =>
  (PLACED_STATUSES as readonly string[]).includes(r.status) && r.verificationStatus !== "REJECTED";

/** Case- and spacing-insensitive key for grouping and for the duplicate guard. */
export const normalizeKey = (v: string) => v.trim().replace(/\s+/g, " ").toLowerCase();

export interface DocumentView {
  id: string;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: Date;
  uploadedBy: PersonRef | null;
  removedAt: Date | null;
  removedBy: PersonRef | null;
  /** Authenticated route; storage URLs are never returned. */
  href: string;
}

export interface PlacementView {
  id: string;
  student: StudentRef;
  companyName: string;
  designation: string;
  status: PlacementStatus;
  offerYear: number;
  joiningYear: number | null;
  /** Annual CTC in lakhs. Always null unless the viewer holds `placement:confidential` for this student. */
  ctcLpa: number | null;
  confidentialVisible: boolean;
  verificationStatus: PlacementVerificationStatus;
  reviewedBy: PersonRef | null;
  reviewedAt: Date | null;
  reviewRemarks: string | null;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedBy: PersonRef | null;
  updatedAt: Date;
  /** Active documents; 0 when the viewer may not see documents. */
  documentCount: number;
  documents: DocumentView[];
  canEdit: boolean;
  canVerify: boolean;
  canDelete: boolean;
}

export interface HistoryEventView {
  id: string;
  action: PlacementEventAction;
  fromStatus: PlacementVerificationStatus | null;
  toStatus: PlacementVerificationStatus | null;
  remarks: string | null;
  changes: Record<string, { from: unknown; to: unknown }> | null;
  actor: PersonRef | null;
  createdAt: Date;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface PlacementCapabilities {
  student: boolean;
  read: boolean;
  record: boolean;
  verify: boolean;
}

export interface CountRow {
  key: string;
  label: string;
  records: number;
  students: number;
}

export interface PlacementOverview {
  scopeLabel: string;
  totalRecords: number;
  /** Distinct students holding at least one offer that is not declined, withdrawn or rejected. */
  placedStudents: number;
  verifiedRecords: number;
  pendingRecords: number;
  verification: { status: PlacementVerificationStatus; count: number }[];
  byStatus: { status: PlacementStatus; count: number }[];
  byYear: CountRow[];
  byDepartment: CountRow[];
  byCompany: CountRow[];
}

export interface PlacementOptions {
  departments: { id: string; name: string }[];
  batches: number[];
  companies: { key: string; name: string }[];
  years: number[];
}

export interface StudentPlacementsView {
  records: PlacementView[];
  placedRecords: number;
  canRecord: boolean;
  confidentialVisible: boolean;
}
