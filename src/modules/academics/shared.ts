import type { StructureTree } from "@/modules/institution/shared";
import type { BacklogRecord, CgpaPolicy, GradeBandInput, ProgressionPoint, ResultFact, Standing } from "./calc";

export type { BacklogRecord, CgpaPolicy, GradeBandInput, ProgressionPoint, ResultFact, Standing };
export { STANDING_LABELS } from "./calc";


export const MARKS_IMPORT_LIMITS = {
  maxRows: 5000,
  maxBytes: 5 * 1024 * 1024,
  extensions: [".xlsx", ".csv"],
} as const;

/** Fields a marks file can supply. The first two identify the row; the rest describe the result. */
export const IMPORT_FIELDS = [
  { key: "studentId", label: "Student ID / admission number", required: true, hints: ["student id", "studentid", "institutional id", "admission number", "admission no", "enrollment", "enrolment", "roll"] },
  { key: "subjectCode", label: "Subject code", required: true, hints: ["subject code", "subjectcode", "course code", "subject"] },
  { key: "marksObtained", label: "Marks obtained", required: true, hints: ["marks obtained", "marks", "obtained", "score"] },
  { key: "maxMarks", label: "Maximum marks", required: false, hints: ["maximum marks", "max marks", "max", "out of", "total marks"] },
  { key: "grade", label: "Grade", required: false, hints: ["grade"] },
  { key: "result", label: "Result status", required: false, hints: ["result status", "result", "status", "pass/fail"] },
] as const;

export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type ImportMapping = Partial<Record<ImportFieldKey, string>>;

export type RowIssueKind = "invalid" | "missing_student" | "duplicate" | "published";

export interface ImportRowReport {
  /** Row number in the source file (the header is row 1). */
  row: number;
  studentId: string;
  subjectCode: string;
  status: "valid" | RowIssueKind;
  errors: string[];
  /** Cells as read from the file, for the downloadable error report. */
  cells: Record<string, string>;
}

export interface ImportValidation {
  total: number;
  valid: number;
  invalid: number;
  duplicates: number;
  missingStudents: number;
  /** Rows blocked because a published result already exists. */
  published: number;
  /** Existing drafts that importing would replace. */
  replacesDrafts: number;
  /** Mapping problems that stop the import entirely (e.g. a required column is not mapped). */
  blocking: string[];
  rows: ImportRowReport[];
}

export interface MarksImportStage {
  id: string;
  fileName: string;
  rowCount: number;
  headers: string[];
  sample: string[][];
  suggestedMapping: ImportMapping;
}

export interface MarksImportSummary {
  id: string;
  fileName: string;
  examinationId: string;
  examinationLabel: string;
  status: "STAGED" | "IMPORTED";
  rowCount: number;
  importedCount: number;
  uploadedBy: string;
  uploadedAt: Date;
  importedAt: Date | null;
  skipped: { invalid: number; duplicates: number; missingStudents: number; published: number } | null;
}

export interface SubjectView {
  id: string;
  departmentId: string;
  departmentName: string;
  code: string;
  name: string;
  credits: number;
  semester: number;
  isActive: boolean;
  allocations: number;
}

export interface GradingSchemeView {
  id: string;
  code: string;
  name: string;
  isDefault: boolean;
  maxGradePoint: number;
  cgpaAttemptPolicy: "LATEST" | "BEST";
  cgpaIncludesFailed: boolean;
  goodStandingMinCgpa: number;
  bands: GradeBandInput[];
}

export interface ExaminationView {
  id: string;
  name: string;
  academicYear: string;
  semester: number;
  departmentId: string;
  departmentName: string;
  schoolId: string | null;
  programId: string;
  programName: string;
  admissionYear: number;
  gradingSchemeId: string;
  gradingSchemeName: string;
  defaultMaxMarks: number;
  drafts: number;
  published: number;
}

export interface AllocationView {
  id: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  semester: number;
  academicYear: string;
}

export interface MappingView {
  id: string;
  department: string | null;
  program: string | null;
  admissionYear: number | null;
  section: string | null;
  semester: number | null;
  from: Date;
  to: Date | null;
}

export interface ResultView extends ResultFact {
  id: string;
  publication: "DRAFT" | "PUBLISHED";
  publishedAt: Date | null;
  percent: number;
}

export interface SemesterBlock {
  semester: number;
  academicYear: string | null;
  sgpa: number | null;
  credits: number;
  creditsEarned: number;
  backlogs: number;
  results: ResultView[];
}

export interface StudentAcademicOverview {
  student: {
    id: string;
    name: string;
    institutionalId: string | null;
    school: string | null;
    department: string | null;
    program: string | null;
    admissionYear: number | null;
    section: string | null;
    currentSemester: number | null;
  };
  semestersCompleted: number;
  standing: Standing;
  cgpa: number | null;
  latestSgpa: number | null;
  activeBacklogs: number;
  policy: CgpaPolicy;
  maxGradePoint: number;
}

export interface StudentAcademicRecord {
  overview: StudentAcademicOverview;
  /** Published results, which are all a student sees. */
  semesters: SemesterBlock[];
  /** Unpublished results; empty unless the viewer may manage marks. */
  drafts: SemesterBlock[];
  backlogs: BacklogRecord[];
  progression: ProgressionPoint[];
  allocations: AllocationView[];
  mappings: MappingView[];
  canManage: boolean;
}

export interface AcademicFilters {
  school?: string;
  dept?: string;
  program?: string;
  year?: number;
  section?: string;
  semester?: number;
}

export interface AcademicDashboard {
  totalStudents: number;
  withPublishedResults: number;
  withActiveBacklogs: number;
  averageSgpa: number | null;
  averageCgpa: number | null;
  semesters: { semester: number; students: number; averageSgpa: number | null; passRate: number | null }[];
  pendingDrafts: number;
}

export interface AcademicFilterOptions {
  schools: { id: string; name: string }[];
  departments: { id: string; name: string; code: string; schoolId: string | null }[];
  semesters: number[];
  /** Configured hierarchy (limited to the actor's departments) for dependent filters. */
  structure: StructureTree;
}

export const toNumber = (v: { toString(): string } | number): number => (typeof v === "number" ? v : Number(v.toString()));
