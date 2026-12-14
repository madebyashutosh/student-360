export {
  authorizeModule,
  canAccessModule,
  canAccessPath,
  describeRoleAccess,
  ensureRegistry,
  getEffectiveAccess,
  getNavigation,
  getPermissionMatrix,
  listAccessHistory,
  listModules,
  listRoleAssignments,
  listRoles,
  resetRolePreset,
  setModuleState,
  setRolePermission,
} from "./service";
export type { RoleAssignmentRow, EffectiveModuleAccess, ModuleView, PermissionMatrix, RoleAccessRow, RoleSummary } from "./service";
export * from "./schemas";
export * from "./shared";
export { denyAccess, requireModulePage, requirePageActor, requireRoleDashboard } from "./guards";
export { moduleKeyForPath } from "./registry";
export {
  authorizeStudentRead,
  authorizeStudentWrite,
  canViewStudentContacts,
  studentReadFilter,
  studentScopeFilter,
  withStudentIdentity,
} from "./student-scope";
