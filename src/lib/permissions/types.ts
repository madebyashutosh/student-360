import type { Role } from "@/generated/prisma/enums";

export type { Role };

/** Who is performing the action. Scope fields are loaded by the module that builds the actor. */
export interface Actor {
  userId: string;
  roles: Role[];
  /** Display identity, used for audit snapshots. */
  name?: string;
  email?: string;
  /** Profile photo URL (authenticated route), for display only. */
  image?: string | null;
  /** Set when the actor is a student. */
  studentId?: string;
  departmentIds?: string[];
  /** Students assigned to this actor as mentor. */
  assignedStudentIds?: string[];
}

/** The record being accessed. Provide whatever is known; missing data denies scoped grants. */
export interface Resource {
  studentId?: string;
  departmentId?: string;
}

/** `resource:action`. Extend as modules are built. */
export type Permission =
  | "student:read"
  | "student:write"
  | "academics:read"
  | "academics:write"
  | "academics:publish"
  | "academics:configure"
  | "attendance:read"
  | "attendance:write"
  | "schedule:read"
  | "schedule:write"
  | "schedule:complete"
  | "mentoring:read"
  | "mentoring:write"
  | "mentoring:assign"
  | "mentoring:refer"
  | "mentoring:confidential"
  | "event:manage"
  | "achievement:read"
  | "achievement:submit"
  | "achievement:write"
  | "achievement:verify"
  | "placement:read"
  | "placement:write"
  | "placement:verify"
  | "placement:confidential"
  | "recognition:read"
  | "recognition:write"
  | "recognition:configure"
  | "conduct:report"
  | "conduct:read"
  | "conduct:review"
  | "conduct:decide"
  | "conduct:respond"
  | "conduct:statistics"
  | "audit:read"
  | "report:read";

/** How far a grant reaches. */
export type Scope = "all" | "department" | "assigned" | "self";

export interface Grant {
  permission: Permission;
  scope: Scope;
}
