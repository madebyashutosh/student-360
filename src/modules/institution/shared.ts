export type BatchStatus = "ACTIVE" | "COMPLETED";
export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = { ACTIVE: "Active", COMPLETED: "Completed" };

export const STRUCTURE_KINDS = ["schools", "departments", "programs", "batches", "divisions", "semesters"] as const;
export type StructureKind = (typeof STRUCTURE_KINDS)[number];

export interface SchoolRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  departments: number;
}

export interface DepartmentRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  schoolId: string | null;
  schoolName: string | null;
  batches: number;
  semesters: number;
  students: number;
}

export interface ProgramRow {
  id: string;
  code: string;
  name: string;
  description: string | null;
  isActive: boolean;
  departmentId: string;
  departmentName: string;
  batches: number;
  offerings: number;
}

export interface BatchRow {
  id: string;
  departmentId: string;
  departmentName: string;
  programId: string | null;
  programName: string | null;
  name: string;
  admissionYear: number;
  startYear: number | null;
  expectedEndYear: number | null;
  status: BatchStatus;
  isActive: boolean;
  divisions: number;
  students: number;
}

export interface DivisionRow {
  id: string;
  batchId: string;
  batchName: string;
  departmentId: string;
  departmentName: string;
  name: string;
  isActive: boolean;
  students: number;
}

export interface SemesterRow {
  id: string;
  departmentId: string;
  departmentName: string;
  number: number;
  name: string;
  isActive: boolean;
}

export interface Page<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
}

/** The whole configured hierarchy, flat, for dependent dropdowns. Small enough to load at once. */
export interface StructureTree {
  schools: { id: string; code: string; name: string; isActive: boolean }[];
  departments: { id: string; code: string; name: string; schoolId: string | null; isActive: boolean }[];
  programs: { id: string; departmentId: string; code: string; name: string; isActive: boolean }[];
  batches: { id: string; departmentId: string; programId: string | null; name: string; admissionYear: number; status: BatchStatus; isActive: boolean }[];
  divisions: { id: string; batchId: string; name: string; isActive: boolean }[];
  semesters: { id: string; departmentId: string; number: number; name: string; isActive: boolean }[];
}

export const emptyTree = (): StructureTree => ({ schools: [], departments: [], programs: [], batches: [], divisions: [], semesters: [] });

export interface FilterSelection {
  school?: string | null;
  dept?: string | null;
  batch?: string | null;
}

/** Filter-bar choices narrowed by the upstream selections (school → department → batch → division). */
export function narrowStructure(tree: StructureTree, sel: FilterSelection) {
  const departments = tree.departments.filter((d) => !sel.school || d.schoolId === sel.school);
  const deptIds = new Set(sel.dept ? [sel.dept] : departments.map((d) => d.id));
  const batches = tree.batches.filter((b) => deptIds.has(b.departmentId));
  const batchIds = new Set(batches.filter((b) => !sel.batch || b.name === sel.batch).map((b) => b.id));
  const divisions = tree.divisions.filter((d) => batchIds.has(d.batchId));
  const semesters = tree.semesters.filter((m) => deptIds.has(m.departmentId));
  const uniq = <T,>(values: T[]) => [...new Set(values)];
  return {
    departments,
    batches: uniq(batches.map((b) => b.name)),
    divisions: uniq(divisions.map((d) => d.name)).sort(),
    semesters: uniq(semesters.map((m) => m.number)).sort((a, b) => a - b),
  };
}

/** Downstream filter keys that must be cleared when an upstream one changes. */
export const FILTER_DOWNSTREAM: Record<string, string[]> = {
  school: ["dept", "batch", "division", "semester"],
  dept: ["batch", "division", "semester"],
  batch: ["division"],
};
