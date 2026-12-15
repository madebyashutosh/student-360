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
  getStructureOverview,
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
export type { AcademicYearRow, StructureOverview } from "./service";
export { STRUCTURE_DELETION_TYPE } from "./deletion";
export { assertDepartmentUsable, assertSemesterConfigured, resolveAssignment } from "./resolve";
export type { AssignmentValues, PreviousAssignment, ResolvedAssignment } from "./resolve";
