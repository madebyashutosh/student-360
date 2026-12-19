import type { AchievementSource, PlacementVerificationStatus, RecordSource, VerificationStatus } from "@/generated/prisma/enums";

/**
 * The institution-wide meaning of a verification state. Each module keeps its own stored status (an achievement has an
 * extra "under review" step; a placement has none) and maps onto this vocabulary here, so no module is rewritten.
 *
 * Only records that genuinely wait on an institutional decision take part: student-submitted achievements and placement
 * records. Recognition (active/withdrawn), staff-recorded participation, marks and attendance are official on entry, and
 * conduct cases have their own confidential outcome workflow; none of them appear in verification counts.
 */
export const VERIFICATION_STATES = ["PENDING", "VERIFIED", "REJECTED", "CORRECTION_REQUESTED"] as const;
export type CommonVerificationStatus = (typeof VERIFICATION_STATES)[number];

export const VERIFICATION_STATE_LABELS: Record<CommonVerificationStatus, string> = {
  PENDING: "Pending",
  VERIFIED: "Verified",
  REJECTED: "Rejected",
  CORRECTION_REQUESTED: "Correction requested",
};

export const VERIFICATION_STATE_BADGE = { PENDING: "pending", VERIFIED: "success", REJECTED: "error", CORRECTION_REQUESTED: "warning" } as const;

export const VERIFICATION_MODULE_KEYS = ["events", "placements"] as const;
export type VerificationModuleKey = (typeof VERIFICATION_MODULE_KEYS)[number];

export interface VerificationModuleInfo {
  label: string;
  /** Record kind shown in lists. */
  recordLabel: string;
  /** The module's own review interface; the dashboard only links to it. */
  reviewRoute: string;
  recordRoute: (id: string) => string;
}

export const VERIFICATION_MODULES: Record<VerificationModuleKey, VerificationModuleInfo> = {
  events: { label: "Events & Achievements", recordLabel: "Achievement", reviewRoute: "/events/queue", recordRoute: (id) => `/events/achievements/${id}` },
  placements: { label: "Placement Records", recordLabel: "Placement", reviewRoute: "/placements/records?verificationStatus=PENDING", recordRoute: (id) => `/placements/records/${id}` },
};

/** Achievement statuses that make up each common state. "Under review" is a stage of Pending. */
export const ACHIEVEMENT_STATUSES_FOR: Record<CommonVerificationStatus, VerificationStatus[]> = {
  PENDING: ["PENDING_VERIFICATION", "UNDER_REVIEW"],
  VERIFIED: ["APPROVED"],
  REJECTED: ["REJECTED"],
  CORRECTION_REQUESTED: ["CORRECTION_REQUESTED"],
};

const ACHIEVEMENT_TO_COMMON: Record<VerificationStatus, CommonVerificationStatus> = {
  PENDING_VERIFICATION: "PENDING",
  UNDER_REVIEW: "PENDING",
  CORRECTION_REQUESTED: "CORRECTION_REQUESTED",
  APPROVED: "VERIFIED",
  REJECTED: "REJECTED",
};

export const fromAchievementStatus = (status: VerificationStatus): CommonVerificationStatus => ACHIEVEMENT_TO_COMMON[status];
/** Placement statuses already use the common vocabulary. */
export const fromPlacementStatus = (status: PlacementVerificationStatus): CommonVerificationStatus => status;

export const RECORD_SOURCES = ["OFFICIAL_STAFF", "STUDENT_SUBMISSION", "BULK_IMPORT", "INSTITUTIONAL_INTEGRATION", "SYSTEM_GENERATED"] as const satisfies readonly RecordSource[];
export const RECORD_SOURCE_LABELS: Record<RecordSource, string> = {
  OFFICIAL_STAFF: "Official staff entry",
  STUDENT_SUBMISSION: "Student submission",
  BULK_IMPORT: "Bulk import",
  INSTITUTIONAL_INTEGRATION: "Institutional integration",
  SYSTEM_GENERATED: "System generated",
};

/** Achievements already record who submitted them; that existing column is the provenance, not a duplicate field. */
export const sourceFromAchievement = (source: AchievementSource): RecordSource => (source === "STUDENT" ? "STUDENT_SUBMISSION" : "OFFICIAL_STAFF");

export interface BreakdownRow {
  key: string;
  label: string;
  counts: Record<CommonVerificationStatus, number>;
  total: number;
}

export interface VerificationItem {
  module: VerificationModuleKey;
  id: string;
  title: string;
  status: CommonVerificationStatus;
  student: { id: string; name: string; institutionalId: string | null; department: string | null };
  source: RecordSource;
  submittedAt: Date;
  route: string;
}

export interface VerificationActivity {
  id: string;
  module: VerificationModuleKey;
  recordId: string;
  recordTitle: string;
  from: CommonVerificationStatus | null;
  to: CommonVerificationStatus;
  actor: string;
  remarks: string | null;
  at: Date;
  route: string;
}

export interface VerificationOverview {
  totals: Record<CommonVerificationStatus, number>;
  byModule: BreakdownRow[];
  byDepartment: BreakdownRow[];
  items: { items: VerificationItem[]; total: number; page: number; pageSize: number; pageCount: number };
  activity: VerificationActivity[];
  /** Modules the viewer may review, for the filter and the "open review" links. */
  modules: { key: VerificationModuleKey; label: string; reviewRoute: string }[];
  departments: { id: string; name: string }[];
  admissionYears: number[];
}

export const emptyCounts = (): Record<CommonVerificationStatus, number> => ({ PENDING: 0, VERIFIED: 0, REJECTED: 0, CORRECTION_REQUESTED: 0 });

export const sumCounts = (counts: Record<CommonVerificationStatus, number>): number => VERIFICATION_STATES.reduce((n, s) => n + counts[s], 0);

/** One normalized step in a record's verification journey, whichever module stores it. */
export interface VerificationHistoryEntry {
  id: string;
  /** Verification-relevant event, e.g. Submitted, Correction requested, Resubmitted, Verified. */
  label: string;
  from: CommonVerificationStatus | null;
  to: CommonVerificationStatus | null;
  actor: string | null;
  remarks: string | null;
  at: Date;
}

/**
 * Whether the person who created (or last edited) a record may also decide on it. Kept per module because the
 * institutional policies differ: achievements are submitted by students and reviewed by someone else, while a
 * placement officer who records a verified offer is the institution's own authority for that record.
 */
export const SELF_VERIFICATION_POLICY: Record<VerificationModuleKey, { allowed: boolean; note: string }> = {
  events: { allowed: false, note: "A reviewer cannot decide on a record they created or last edited." },
  placements: { allowed: true, note: "Placement Staff record offers as verified; the creator is the verifying authority and the decision is audited." },
};
