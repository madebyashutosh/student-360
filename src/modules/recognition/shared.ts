import type { RecognitionStatus } from "@/generated/prisma/enums";
import type { PersonRef, StudentRef } from "@/modules/mentoring";

export type { RecognitionStatus };

/** Recognition shares the registry key that existed before the module was split from conduct. */
export const MODULE = "recognition-conduct";
export const BUCKET = "recognition-documents" as const;
export const MAX_DOCUMENTS_PER_RECORD = 5;

export const RECOGNITION_STATUSES = ["ACTIVE", "WITHDRAWN"] as const satisfies readonly RecognitionStatus[];
export const RECOGNITION_STATUS_LABELS: Record<RecognitionStatus, string> = { ACTIVE: "Active", WITHDRAWN: "Withdrawn" };
export const RECOGNITION_STATUS_BADGE: Record<RecognitionStatus, "success" | "neutral"> = { ACTIVE: "success", WITHDRAWN: "neutral" };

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

export interface CategoryView {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  badges: BadgeView[];
}

export interface BadgeView {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface RecognitionView {
  id: string;
  student: StudentRef;
  category: { id: string; name: string };
  badge: { id: string; name: string } | null;
  title: string;
  remarks: string | null;
  recognitionDate: Date;
  issuingDepartment: { id: string; name: string } | null;
  issuingAuthority: string | null;
  status: RecognitionStatus;
  withdrawnAt: Date | null;
  withdrawnReason: string | null;
  withdrawnBy: PersonRef | null;
  createdBy: PersonRef | null;
  createdAt: Date;
  updatedBy: PersonRef | null;
  updatedAt: Date;
  documentCount: number;
  documents: DocumentView[];
  canEdit: boolean;
  canDelete: boolean;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface RecognitionCapabilities {
  student: boolean;
  read: boolean;
  record: boolean;
  configure: boolean;
}

export interface CountRow {
  key: string;
  label: string;
  count: number;
}

export interface RecognitionOverview {
  scopeLabel: string;
  total: number;
  /** Distinct students holding at least one active recognition. */
  recognizedStudents: number;
  byCategory: CountRow[];
  byDepartment: CountRow[];
  byBatch: CountRow[];
  byYear: CountRow[];
  /** The most frequently awarded categories, highest first. */
  topCategories: CountRow[];
}

export interface RecognitionOptions {
  departments: { id: string; name: string }[];
  batches: number[];
  years: number[];
  categories: { id: string; name: string }[];
  badges: { id: string; name: string; categoryId: string }[];
}

export interface StudentRecognitionView {
  records: RecognitionView[];
  canRecord: boolean;
}
