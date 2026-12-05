import { AppError } from "@/lib/errors/app-error";
import { ROLE_GRANTS } from "./grants";
import type { Actor, Grant, Permission, Resource } from "./types";

function scopeAllows(grant: Grant, actor: Actor, resource: Resource): boolean {
  switch (grant.scope) {
    case "all":
      return true;
    case "self":
      return !!actor.studentId && resource.studentId === actor.studentId;
    case "assigned":
      return (
        !!resource.studentId &&
        !!actor.assignedStudentIds?.includes(resource.studentId)
      );
    case "department":
      return (
        !!resource.departmentId &&
        !!actor.departmentIds?.includes(resource.departmentId)
      );
    case "batch":
      return !!resource.batchId && !!actor.batchIds?.includes(resource.batchId);
  }
}

/** Pure, synchronous permission check. Deny by default. */
export function can(
  actor: Actor,
  permission: Permission,
  resource: Resource = {},
): boolean {
  return actor.roles.some((role) =>
    ROLE_GRANTS[role].some(
      (grant) =>
        grant.permission === permission && scopeAllows(grant, actor, resource),
    ),
  );
}

/** Throws FORBIDDEN when the actor lacks the permission. Call in services. */
export function authorize(
  actor: Actor,
  permission: Permission,
  resource: Resource = {},
): void {
  if (!can(actor, permission, resource)) throw AppError.forbidden();
}
