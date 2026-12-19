import type { LecturePlanStatus, OfferingStatus, SubjectCategory } from "@/generated/prisma/enums";

export const MODULE = "subject-management";

export type { LecturePlanStatus, OfferingStatus, SubjectCategory };

export const SUBJECT_CATEGORIES = ["THEORY", "PRACTICAL", "THEORY_PRACTICAL", "PROJECT", "ELECTIVE", "OTHER"] as const satisfies readonly SubjectCategory[];
export const CATEGORY_LABELS: Record<SubjectCategory, string> = {
  THEORY: "Theory",
  PRACTICAL: "Practical / Lab",
  THEORY_PRACTICAL: "Theory + Practical",
  PROJECT: "Project",
  ELECTIVE: "Elective",
  OTHER: "Other",
};

export const PLAN_STATUS_LABELS: Record<LecturePlanStatus, string> = { DRAFT: "Draft", PUBLISHED: "Published", ARCHIVED: "Archived" };
export const OFFERING_STATUS_LABELS: Record<OfferingStatus, string> = { ACTIVE: "Active", ARCHIVED: "Archived" };

export const SUBJECT_TABS = ["overview", "catalogue", "offerings", "plans", "assignments", "references", "history"] as const;
export type SubjectTab = (typeof SUBJECT_TABS)[number];
export const SUBJECT_TAB_LABELS: Record<SubjectTab, string> = {
  overview: "Overview",
  catalogue: "Subject Catalogue",
  offerings: "Subject Offerings",
  plans: "Lecture Plans",
  assignments: "Faculty Assignments",
  references: "References",
  history: "History",
};

/** The academic context of an offering. A missing narrowing value means "all". */
export interface OfferingScope {
  departmentId: string;
  programId?: string | null;
  semester: number;
  admissionYear?: number | null;
  sectionId?: string | null;
  academicYear?: string | null;
}

/** Canonical key of an offering's context, unique per subject. The migration backfill uses the same format. */
export function offeringScopeKey(s: OfferingScope): string {
  return [s.departmentId, s.programId ?? "-", s.semester, s.admissionYear ?? "-", s.sectionId ?? "-", s.academicYear ?? "-"].join("|");
}

/** Case- and punctuation-insensitive form of a subject code, for universal uniqueness checks. */
export const normalizeCode = (code: string): string => code.trim().toUpperCase().replace(/[\s._/-]+/g, "");

/** Version number for a new lecture plan version: one above the highest ever used, so numbers are never reused. */
export const nextVersionNumber = (existing: readonly number[]): number => (existing.length ? Math.max(...existing) : 0) + 1;

export interface SubjectRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  category: SubjectCategory;
  credits: number;
  typicalSemester: number;
  departmentId: string;
  departmentName: string;
  isActive: boolean;
  activeOfferings: number;
  publishedVersion: number | null;
  updatedAt: string;
}

export interface SubjectUsage {
  offerings: number;
  activeOfferings: number;
  allocations: number;
  results: number;
  attendanceSessions: number;
  facultyAssignments: number;
  attendanceThresholds: number;
  sectionPlans: number;
  scheduledLectures: number;
  lectures: number;
  planVersions: number;
  requiredBy: number;
}

export interface SubjectDetail extends SubjectRow {
  prerequisites: { id: string; code: string; name: string }[];
  requiredBy: { id: string; code: string; name: string }[];
  createdAt: string;
  usage: SubjectUsage;
  /** Why archiving is blocked, or null when it is allowed. */
  archiveBlocker: string | null;
  /** Why deleting is blocked, or null when it is allowed. */
  deleteBlocker: string | null;
}

export interface OfferingRow {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  departmentName: string;
  schoolName: string | null;
  programId: string | null;
  programName: string | null;
  admissionYear: number | null;
  sectionId: string | null;
  sectionName: string | null;
  semester: number;
  academicYear: string | null;
  status: OfferingStatus;
}

export interface VersionTopic {
  id?: string;
  sequence: number;
  type: "THEORY" | "PRACTICAL";
  topic: string;
  durationMinutes: number | null;
}

export interface VersionRow {
  id: string;
  subjectId: string;
  version: number;
  title: string;
  status: LecturePlanStatus;
  effectiveAcademicYear: string | null;
  changeSummary: string | null;
  basedOnVersion: number | null;
  topicCount: number;
  theory: number;
  practical: number;
  sectionPlans: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  publishedAt: string | null;
  publishedBy: string | null;
  archivedAt: string | null;
}

export interface VersionDetail extends VersionRow {
  topics: VersionTopic[];
}

/** Lecture plan row for the cross-subject list (All / Draft / Published). */
export interface PlanListRow extends VersionRow {
  subjectCode: string;
  subjectName: string;
  departmentName: string;
}
