export * from "./shared";
export * from "./schemas";
export {
  createDepartment,
  createSection,
  createProgram,
  createSchool,
  createSemesters,
  deleteStructure,
  previewStructureDeletion,
  listAcademicYears,
  getStructureTree,
  listDepartments,
  listSections,
  listPrograms,
  listSchools,
  listStructureHistory,
  listSemesters,
  loadStructure,
  setStructureActive,
  updateDepartment,
  updateSection,
  updateProgram,
  updateSchool,
  updateSemester,
} from "./service";
export { getStructureHierarchy, getStructureOverview } from "./overview";
export type { StructureOverview } from "./overview";
export type { AcademicYearRow } from "./service";
export type { HealthItem, HierarchyNode, HierarchyData, DepartmentDistributionRow, AcademicOverview } from "./overview-calc";
export { STRUCTURE_DELETION_TYPE } from "./deletion";
export { assertDepartmentUsable, assertSemesterConfigured, resolveAssignment } from "./resolve";
export type { AssignmentValues, PreviousAssignment, ResolvedAssignment } from "./resolve";
