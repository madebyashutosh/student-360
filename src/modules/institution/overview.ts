import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import {
  buildDistribution,
  buildHierarchy,
  computeHealth,
  summarizeAcademic,
  type AcademicOverview,
  type DepartmentDistributionRow,
  type HealthItem,
  type HierarchyData,
} from "./overview-calc";
import { loadAcademicYears, loadStructure, type AcademicYearRow } from "./service";
import type { StructureKind, StructureTree } from "./shared";

const MODULE = "institution-structure";

export interface StructureOverview {
  /** The flat structure the hierarchy was built from; feeds the edit dialogs. */
  tree: StructureTree;
  counts: Record<StructureKind, { active: number; total: number }>;
  /** Academic years are derived labels, so they have no active/inactive state. */
  years: AcademicYearRow[];
  hierarchy: HierarchyData;
  distribution: DepartmentDistributionRow[];
  health: HealthItem[];
  academic: AcademicOverview;
  coverage: {
    students: number;
    studentsPlaced: number;
    activeOfferings: number;
    activeSections: number;
    sectionsWithStudents: number;
    activeDepartments: number;
    departmentsWithCalendar: number;
  };
}

/** Everything the Overview tab shows, aggregated server-side from the structure, calendars, offerings and students. */
export async function getStructureOverview(actor: Actor): Promise<StructureOverview> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [tree, bySection, byDepartment, activeOfferings, calendars, years, described] = await Promise.all([
    loadStructure({ includeInactive: true }),
    prisma.studentProfile.groupBy({ by: ["sectionId"], _count: { _all: true } }),
    prisma.userProfile.groupBy({ by: ["departmentId"], where: { departmentId: { not: null }, user: { studentProfile: { isNot: null } } }, _count: { _all: true } }),
    prisma.subjectOffering.count({ where: { status: "ACTIVE" } }),
    prisma.semesterCalendar.findMany({ select: { departmentId: true, semester: true, startDate: true, endDate: true, status: true } }),
    loadAcademicYears(),
    Promise.all([
      prisma.school.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
      prisma.department.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
      prisma.program.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
    ]),
  ]);
  const descriptions = new Map(described.flat().map((r) => [r.id, r.description]));

  const tally = (rows: { isActive: boolean }[]) => ({ active: rows.filter((x) => x.isActive).length, total: rows.length });
  const counts: StructureOverview["counts"] = {
    schools: tally(tree.schools),
    departments: tally(tree.departments),
    programs: tally(tree.programs),
    sections: tally(tree.sections),
    semesters: tally(tree.semesters),
  };

  const sectionStudents = new Map<string, number>();
  let students = 0;
  let studentsPlaced = 0;
  for (const g of bySection) {
    students += g._count._all;
    if (g.sectionId) { studentsPlaced += g._count._all; sectionStudents.set(g.sectionId, g._count._all); }
  }
  const studentsByDepartment = new Map<string, number>();
  for (const g of byDepartment) if (g.departmentId) studentsByDepartment.set(g.departmentId, g._count._all);

  const now = new Date();
  const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  const activeSections = tree.sections.filter((s) => s.isActive);
  const activeDepartments = tree.departments.filter((d) => d.isActive);
  const calendarDepartments = new Set(calendars.map((c) => c.departmentId));

  return {
    tree,
    counts,
    years,
    hierarchy: buildHierarchy(tree, sectionStudents, descriptions),
    distribution: buildDistribution(tree, studentsByDepartment),
    health: computeHealth({ tree, students: { total: students, placed: studentsPlaced }, academicYears: years.length, calendars }),
    academic: summarizeAcademic(tree, calendars, today),
    coverage: {
      students,
      studentsPlaced,
      activeOfferings,
      activeSections: activeSections.length,
      sectionsWithStudents: activeSections.filter((s) => (sectionStudents.get(s.id) ?? 0) > 0).length,
      activeDepartments: activeDepartments.length,
      departmentsWithCalendar: activeDepartments.filter((d) => calendarDepartments.has(d.id)).length,
    },
  };
}

/** The whole hierarchy with child and student counts, for the Relationships explorer. */
export async function getStructureHierarchy(actor: Actor): Promise<{ tree: StructureTree; hierarchy: HierarchyData }> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [tree, bySection, described] = await Promise.all([
    loadStructure({ includeInactive: true }),
    prisma.studentProfile.groupBy({ by: ["sectionId"], _count: { _all: true } }),
    Promise.all([
      prisma.school.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
      prisma.department.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
      prisma.program.findMany({ where: { description: { not: null } }, select: { id: true, description: true } }),
    ]),
  ]);
  const sectionStudents = new Map<string, number>();
  for (const g of bySection) if (g.sectionId) sectionStudents.set(g.sectionId, g._count._all);
  const descriptions = new Map(described.flat().map((r) => [r.id, r.description]));
  return { tree, hierarchy: buildHierarchy(tree, sectionStudents, descriptions) };
}
