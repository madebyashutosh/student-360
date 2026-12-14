export type SectionStatus = "ACTIVE" | "COMPLETED";
export const SECTION_STATUS_LABELS: Record<SectionStatus, string> = { ACTIVE: "Active", COMPLETED: "Completed" };

export const STRUCTURE_KINDS = ["schools", "departments", "programs", "sections", "semesters"] as const;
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
  programs: number;
  sections: number;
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
  schoolId: string | null;
  schoolName: string | null;
  sections: number;
  students: number;
  offerings: number;
}

/** A Section as the application shows it: "Section A" under a program, for an admission year. */
export interface SectionRow {
  id: string;
  name: string;
  isActive: boolean;
  status: SectionStatus;
  programId: string;
  programCode: string;
  programName: string;
  departmentId: string;
  departmentName: string;
  schoolId: string | null;
  schoolName: string | null;
  admissionYear: number;
  expectedGraduationYear: number | null;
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
  sections: { id: string; programId: string; departmentId: string; name: string; admissionYear: number; expectedGraduationYear: number | null; status: SectionStatus; isActive: boolean }[];
  semesters: { id: string; departmentId: string; number: number; name: string; isActive: boolean }[];
}

export const emptyTree = (): StructureTree => ({ schools: [], departments: [], programs: [], sections: [], semesters: [] });

export const sectionLabel = (name: string | null | undefined) => (name ? `Section ${name}` : "No section");
export const admissionYearLabel = (admissionYear: number) => `Admission year ${admissionYear}`;
/** "2025–2029", or just "2025" while the graduation year is unknown. */
export const yearRange = (admissionYear: number, graduationYear: number | null) => (graduationYear ? `${admissionYear}–${graduationYear}` : `${admissionYear}`);

/** Unambiguous dropdown text for a section: "Section A · CSE 2025" (the label alone is not unique). */
export function sectionOptionLabel(tree: StructureTree, section: StructureTree["sections"][number]): string {
  const program = tree.programs.find((p) => p.id === section.programId);
  return `${sectionLabel(section.name)} · ${program ? `${program.code} ` : ""}${section.admissionYear}`;
}

/** Active departments, programs and sections in the shape the offering and filter dialogs expect. */
export function structureOptions(tree: StructureTree) {
  return {
    departments: tree.departments.filter((d) => d.isActive).map((d) => ({ id: d.id, name: d.name })),
    programs: tree.programs.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name, departmentId: p.departmentId })),
    sections: tree.sections.filter((s) => s.isActive).map((s) => ({ id: s.id, name: s.name, programId: s.programId, admissionYear: s.admissionYear })),
  };
}

export interface FilterSelection {
  school?: string | null;
  dept?: string | null;
  program?: string | null;
  year?: string | number | null;
}

/** Filter-bar choices narrowed by the upstream selections (school → department → program → admission year → section). */
export function narrowStructure(tree: StructureTree, sel: FilterSelection) {
  const departments = tree.departments.filter((d) => !sel.school || d.schoolId === sel.school);
  const deptIds = new Set(sel.dept ? [sel.dept] : departments.map((d) => d.id));
  const programs = tree.programs.filter((p) => deptIds.has(p.departmentId));
  const programIds = new Set(sel.program ? [sel.program] : programs.map((p) => p.id));
  const year = sel.year ? Number(sel.year) : null;
  const sections = tree.sections.filter((s) => programIds.has(s.programId) && (year === null || s.admissionYear === year));
  const years = [...new Set(tree.sections.filter((s) => programIds.has(s.programId)).map((s) => s.admissionYear))].sort((a, b) => b - a);
  const semesters = tree.semesters.filter((m) => deptIds.has(m.departmentId));
  return {
    departments,
    programs,
    years,
    sections: sections.map((s) => ({ value: s.id, label: sectionOptionLabel(tree, s) })),
    semesters: [...new Set(semesters.map((m) => m.number))].sort((a, b) => a - b),
  };
}

/** Downstream filter keys that must be cleared when an upstream one changes. */
export const FILTER_DOWNSTREAM: Record<string, string[]> = {
  school: ["dept", "program", "year", "section", "semester"],
  dept: ["program", "year", "section", "semester"],
  program: ["year", "section"],
  year: ["section"],
};

/** "CSE 2025": a program and the admission year of one of its groups. */
export const programYear = (programCode: string, admissionYear: number) => `${programCode} ${admissionYear}`;
/** "Section A · CSE 2025" for a section loaded with its program. */
export const sectionTitle = (s: { name: string; admissionYear: number; program: { code: string } }) => `${sectionLabel(s.name)} · ${programYear(s.program.code, s.admissionYear)}`;
