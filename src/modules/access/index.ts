export {
  authorizeModule,
  canAccessModule,
  canAccessPath,
  describeRoleAccess,
  ensureRegistry,
  getNavigation,
  getPermissionMatrix,
  listModules,
  listRoles,
  resetRolePreset,
  setModuleState,
  setRolePermission,
} from "./service";
export type { ModuleView, PermissionMatrix, RoleAccessRow, RoleSummary } from "./service";
export * from "./schemas";
export * from "./shared";
export { requireModulePage, requirePageActor, requireRoleDashboard } from "./guards";
