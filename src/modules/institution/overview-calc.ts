import type { StructureTree } from "./shared";
import { yearRange } from "./shared";

/** Pure rules behind the Institutional Structure overview: hierarchy, health checks, distribution and calendar states. */

export interface HierarchyNode {
  id: string;
  kind: "schools" | "departments" | "programs" | "sections";
  label: string;
  /** The entity's own name (a section's label is prefixed with "Section"). */
  name: string;
  description: string | null;
  /** Sections only. */
  admissionYear?: number;
  graduationYear?: number | null;
  /** Short identifier shown in monospace (school, department and program codes). */
  code?: string;
  /** Secondary text, e.g. a section's admission-to-graduation range. */
  detail?: string;
  isActive: boolean;
  /** Students placed in sections of this unit (summed over its programs for departments and schools). */
  students: number | null;
  /** Active descendants. */
  counts: { departments: number; programs: number; sections: number };
  /** Short business-rule problems with this entity; empty when the entity is complete. */
  issues: string[];
  children: HierarchyNode[];
}

export interface HierarchyData {
  schools: HierarchyNode[];
  /** Departments that do not belong to any school. */
  unassigned: HierarchyNode[];
  totals: { schools: number; departments: number; programs: number; sections: number; students: number };
  /** Entities with at least one issue. */
  issueCount: number;
}

export function buildHierarchy(tree: StructureTree, sectionStudents: ReadonlyMap<string, number>, descriptions: ReadonlyMap<string, string | null> = new Map()): HierarchyData {
  const describe = (id: string) => descriptions.get(id) ?? null;
  const schoolById = new Map(tree.schools.map((s) => [s.id, s]));
  const departmentById = new Map(tree.departments.map((d) => [d.id, d]));
  const programById = new Map(tree.programs.map((p) => [p.id, p]));
  let issueCount = 0;
  const flag = (node: HierarchyNode) => { if (node.issues.length) issueCount += 1; return node; };

  const sectionNode = (s: StructureTree["sections"][number]): HierarchyNode => {
    const issues: string[] = [];
    if (s.isActive && programById.get(s.programId)?.isActive === false) issues.push("Active under an inactive program");
    return flag({ id: s.id, kind: "sections", label: `Section ${s.name}`, name: s.name, description: null, admissionYear: s.admissionYear, graduationYear: s.expectedGraduationYear, detail: yearRange(s.admissionYear, s.expectedGraduationYear), isActive: s.isActive, students: sectionStudents.get(s.id) ?? 0, counts: { departments: 0, programs: 0, sections: 0 }, issues, children: [] });
  };

  const programNode = (p: StructureTree["programs"][number]): HierarchyNode => {
    const sections = tree.sections.filter((s) => s.programId === p.id).sort((a, b) => b.admissionYear - a.admissionYear || a.name.localeCompare(b.name));
    const issues: string[] = [];
    if (p.isActive && !sections.some((s) => s.isActive)) issues.push("No active section");
    if (p.isActive && departmentById.get(p.departmentId)?.isActive === false) issues.push("Active under an inactive department");
    const children = sections.map(sectionNode);
    return flag({
      id: p.id, kind: "programs", label: p.name, name: p.name, description: describe(p.id), code: p.code, isActive: p.isActive,
      students: children.reduce((n, c) => n + (c.students ?? 0), 0),
      counts: { departments: 0, programs: 0, sections: sections.filter((s) => s.isActive).length },
      issues, children,
    });
  };

  const departmentNode = (d: StructureTree["departments"][number]): HierarchyNode => {
    const children = tree.programs.filter((p) => p.departmentId === d.id).map(programNode);
    const issues: string[] = [];
    if (d.isActive && !d.schoolId) issues.push("Not assigned to a school");
    if (d.isActive && d.schoolId && schoolById.get(d.schoolId)?.isActive === false) issues.push("Active under an inactive school");
    if (d.isActive && !children.some((c) => c.isActive)) issues.push("No active program");
    return flag({
      id: d.id, kind: "departments", label: d.name, name: d.name, description: describe(d.id), code: d.code, isActive: d.isActive, students: children.reduce((n, c) => n + (c.students ?? 0), 0),
      counts: { departments: 0, programs: children.filter((c) => c.isActive).length, sections: children.filter((c) => c.isActive).reduce((n, c) => n + c.counts.sections, 0) },
      issues, children,
    });
  };

  const schools = tree.schools.map((s): HierarchyNode => {
    const children = tree.departments.filter((d) => d.schoolId === s.id).map(departmentNode);
    const issues = s.isActive && !children.some((c) => c.isActive) ? ["No active department"] : [];
    const activeChildren = children.filter((c) => c.isActive);
    return flag({
      id: s.id, kind: "schools", label: s.name, name: s.name, description: describe(s.id), code: s.code, isActive: s.isActive, students: children.reduce((n, c) => n + (c.students ?? 0), 0),
      counts: { departments: activeChildren.length, programs: activeChildren.reduce((n, c) => n + c.counts.programs, 0), sections: activeChildren.reduce((n, c) => n + c.counts.sections, 0) },
      issues, children,
    });
  });
  const unassigned = tree.departments.filter((d) => !d.schoolId).map(departmentNode);

  let students = 0;
  for (const n of sectionStudents.values()) students += n;
  const active = (rows: { isActive: boolean }[]) => rows.filter((r) => r.isActive).length;
  return {
    schools,
    unassigned,
    totals: { schools: active(tree.schools), departments: active(tree.departments), programs: active(tree.programs), sections: active(tree.sections), students },
    issueCount,
  };
}

export interface HealthItem {
  id: string;
  severity: "warning" | "info";
  count: number;
  label: string;
  explanation: string;
  href: string;
  action: string;
}

export interface HealthContext {
  tree: StructureTree;
  students: { total: number; placed: number };
  academicYears: number;
  /** Department and semester number of every dated semester calendar. */
  calendars: { departmentId: string; semester: number }[];
}

const HIERARCHY = "/admin/structure?tab=hierarchy";

/** Explicit, countable configuration checks. Only checks that currently fail are returned. */
export function computeHealth({ tree, students, academicYears, calendars }: HealthContext): HealthItem[] {
  const school = new Map(tree.schools.map((s) => [s.id, s]));
  const department = new Map(tree.departments.map((d) => [d.id, d]));
  const program = new Map(tree.programs.map((p) => [p.id, p]));
  const activeSchools = tree.schools.filter((s) => s.isActive);
  const activeDepartments = tree.departments.filter((d) => d.isActive);
  const activePrograms = tree.programs.filter((p) => p.isActive);
  const activeSemesters = tree.semesters.filter((m) => m.isActive);

  const noSchool = activeDepartments.filter((d) => !d.schoolId).length;
  const schoolsWithoutDepartments = activeSchools.filter((s) => !activeDepartments.some((d) => d.schoolId === s.id)).length;
  const departmentsWithoutPrograms = activeDepartments.filter((d) => !activePrograms.some((p) => p.departmentId === d.id)).length;
  const programsWithoutSections = activePrograms.filter((p) => !tree.sections.some((s) => s.programId === p.id && s.isActive)).length;

  const orphans = {
    departments: activeDepartments.filter((d) => d.schoolId && school.get(d.schoolId)?.isActive === false).length,
    programs: activePrograms.filter((p) => department.get(p.departmentId)?.isActive === false).length,
    sections: tree.sections.filter((s) => s.isActive && program.get(s.programId)?.isActive === false).length,
    semesters: activeSemesters.filter((m) => department.get(m.departmentId)?.isActive === false).length,
  };
  const orphanTotal = orphans.departments + orphans.programs + orphans.sections + orphans.semesters;
  const orphanParts = [
    [orphans.departments, "department", "departments"], [orphans.programs, "program", "programs"],
    [orphans.sections, "section", "sections"], [orphans.semesters, "semester", "semesters"],
  ] as const;
  const orphanText = orphanParts.filter(([n]) => n > 0).map(([n, one, many]) => `${n} ${n === 1 ? one : many}`).join(", ");
  const orphanHref = orphans.departments ? `${HIERARCHY}&kind=departments` : orphans.programs ? `${HIERARCHY}&kind=programs` : orphans.sections ? `${HIERARCHY}&kind=sections` : "/admin/structure?tab=periods";

  const dated = new Set(calendars.map((c) => `${c.departmentId}:${c.semester}`));
  const undated = activeSemesters.filter((m) => !dated.has(`${m.departmentId}:${m.number}`)).length;
  const yearMissing = academicYears === 0 && (activeSemesters.length > 0 || activePrograms.length > 0);
  const unplaced = Math.max(0, students.total - students.placed);

  const items: HealthItem[] = [
    { id: "no-school", severity: "warning", count: noSchool, label: "Departments without a school", explanation: "Active departments should belong to a school so they appear in the hierarchy.", href: `${HIERARCHY}&kind=departments`, action: "Assign schools" },
    { id: "empty-school", severity: "warning", count: schoolsWithoutDepartments, label: "Schools without departments", explanation: "An active school has no active department.", href: `${HIERARCHY}&kind=departments`, action: "Add departments" },
    { id: "no-program", severity: "warning", count: departmentsWithoutPrograms, label: "Departments without programs", explanation: "No active program is defined, so no students can be placed in them.", href: `${HIERARCHY}&kind=programs`, action: "Add programs" },
    { id: "no-section", severity: "warning", count: programsWithoutSections, label: "Programs without sections", explanation: "Active programs need a section before students and subjects can be placed.", href: `${HIERARCHY}&kind=sections`, action: "Add sections" },
    { id: "inactive-parent", severity: "warning", count: orphanTotal, label: "Active entries under an inactive parent", explanation: `${orphanText}. They cannot be used while their parent is inactive.`, href: orphanHref, action: "Review" },
    { id: "no-year", severity: "warning", count: yearMissing ? 1 : 0, label: "No academic year configured", explanation: "An academic year exists once its first semester calendar is saved.", href: "/admin/structure?tab=periods", action: "Set up academic year" },
    { id: "undated-semester", severity: "info", count: undated, label: "Semester definitions without a dated calendar", explanation: "Defined semesters that no semester calendar uses yet. They are not active academic periods.", href: "/admin/structure?tab=periods", action: "Open Academic Periods" },
    { id: "unplaced-students", severity: "info", count: unplaced, label: "Student profiles without a section", explanation: "These students are not yet placed in the hierarchy.", href: "/students", action: "Open students" },
  ];
  return items.filter((i) => i.count > 0);
}

export interface DepartmentDistributionRow {
  id: string;
  code: string;
  name: string;
  programs: number;
  sections: number;
  students: number;
}

/** Active departments with their active programs, active sections and student profiles. */
export function buildDistribution(tree: StructureTree, studentsByDepartment: ReadonlyMap<string, number>): DepartmentDistributionRow[] {
  return tree.departments
    .filter((d) => d.isActive)
    .map((d) => ({
      id: d.id,
      code: d.code,
      name: d.name,
      programs: tree.programs.filter((p) => p.isActive && p.departmentId === d.id).length,
      sections: tree.sections.filter((s) => s.isActive && s.departmentId === d.id).length,
      students: studentsByDepartment.get(d.id) ?? 0,
    }));
}

export type CalendarPhase = "draft" | "upcoming" | "active" | "completed";

/** A draft calendar is not in force; otherwise the phase follows the calendar's dates. Dates are UTC dates. */
export function calendarPhase(c: { startDate: Date; endDate: Date; status: "DRAFT" | "ACTIVE" | "LOCKED" }, today: Date): CalendarPhase {
  if (c.status === "DRAFT") return "draft";
  if (today < c.startDate) return "upcoming";
  if (today > c.endDate) return "completed";
  return "active";
}

export interface AcademicOverview {
  semesterDefinitions: { active: number; total: number };
  calendars: Record<CalendarPhase, number> & { total: number };
  /** Active semester definitions that no dated calendar uses. */
  definitionsWithoutCalendar: number;
}

export function summarizeAcademic(
  tree: StructureTree,
  calendars: { departmentId: string; semester: number; startDate: Date; endDate: Date; status: "DRAFT" | "ACTIVE" | "LOCKED" }[],
  today: Date,
): AcademicOverview {
  const phases: AcademicOverview["calendars"] = { total: calendars.length, draft: 0, upcoming: 0, active: 0, completed: 0 };
  for (const c of calendars) phases[calendarPhase(c, today)] += 1;
  const dated = new Set(calendars.map((c) => `${c.departmentId}:${c.semester}`));
  const active = tree.semesters.filter((m) => m.isActive);
  return {
    semesterDefinitions: { active: active.length, total: tree.semesters.length },
    calendars: phases,
    definitionsWithoutCalendar: active.filter((m) => !dated.has(`${m.departmentId}:${m.number}`)).length,
  };
}
