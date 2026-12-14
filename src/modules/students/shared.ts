import type { StructureTree } from "@/modules/institution/shared";
import type { AcademicStatus, AccountStatus, Gender } from "@/generated/prisma/enums";

export type { AcademicStatus, Gender };

export const ACADEMIC_STATUSES = ["ACTIVE", "ON_LEAVE", "GRADUATED", "DISCONTINUED"] as const satisfies readonly AcademicStatus[];

export const ACADEMIC_STATUS_LABELS: Record<AcademicStatus, string> = {
  ACTIVE: "Active",
  ON_LEAVE: "On leave",
  GRADUATED: "Graduated",
  DISCONTINUED: "Discontinued",
};

export const ACADEMIC_STATUS_BADGE: Record<AcademicStatus, "success" | "warning" | "info" | "neutral"> = {
  ACTIVE: "success",
  ON_LEAVE: "warning",
  GRADUATED: "info",
  DISCONTINUED: "neutral",
};

export const GENDERS = ["FEMALE", "MALE", "NON_BINARY", "PREFER_NOT_TO_SAY"] as const satisfies readonly Gender[];

export const GENDER_LABELS: Record<Gender, string> = {
  FEMALE: "Female",
  MALE: "Male",
  NON_BINARY: "Non-binary",
  PREFER_NOT_TO_SAY: "Prefer not to say",
};

export const STUDENT_PAGE_SIZES = [10, 25, 50, 100] as const;

export const STUDENT_SORT_KEYS = ["name", "institutionalId", "admissionNumber", "admissionYear", "semester", "createdAt"] as const;
export type StudentSortKey = (typeof STUDENT_SORT_KEYS)[number];

export interface StudentRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  institutionalId: string | null;
  admissionNumber: string;
  admissionYear: number;
  department: { id: string; name: string; code: string } | null;
  school: { id: string; name: string } | null;
  program: { id: string; name: string; code: string } | null;
  sectionId: string | null;
  /** Section label only (e.g. "A"); with `admissionYear` it identifies the section. */
  section: string | null;
  semester: number | null;
  academicStatus: AcademicStatus;
  accountStatus: AccountStatus;
  createdAt: Date;
}

export interface StudentSummary {
  total: number;
  active: number;
  graduated: number;
  /** On leave or discontinued. */
  inactive: number;
  /** Missing any of: date of birth, phone, department, program/section, semester, guardian, emergency contact. */
  incomplete: number;
}

export interface StudentFilterOptions {
  schools: { id: string; name: string }[];
  departments: { id: string; name: string; code: string; schoolId: string | null }[];
  semesters: number[];
  admissionYears: number[];
  structure: StructureTree;
}

export interface StudentListResult {
  items: StudentRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

export interface ContactView {
  name: string;
  relationship: string;
  phone: string;
  email: string | null;
}

export type TimelineKind = "admission" | "profile" | "status" | "photo" | "account" | "contacts";

export interface TimelineEvent {
  id: string;
  kind: TimelineKind;
  title: string;
  description: string;
  at: Date;
  /** Present only when the viewer may see who performed the action. */
  actor: string | null;
  /** Verification state for entries that go through verification; none of the current sources do. */
  verification: "verified" | "pending" | null;
}
