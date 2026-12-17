import type { AccountStatus, Role } from "@/generated/prisma/enums";

export type { AccountStatus, Role };

export const ACCOUNT_STATUSES = [
  "ACTIVE",
  "INVITED",
  "PENDING_ACTIVATION",
  "SUSPENDED",
  "DEACTIVATED",
] as const satisfies readonly AccountStatus[];

export const STATUS_LABELS: Record<AccountStatus, string> = {
  ACTIVE: "Active",
  INVITED: "Invited",
  PENDING_ACTIVATION: "Pending activation",
  SUSPENDED: "Suspended",
  DEACTIVATED: "Deactivated",
};

/** Maps account status onto the shared StatusBadge variants. */
export const STATUS_BADGE: Record<AccountStatus, "success" | "info" | "pending" | "warning" | "neutral"> = {
  ACTIVE: "success",
  INVITED: "info",
  PENDING_ACTIVATION: "pending",
  SUSPENDED: "warning",
  DEACTIVATED: "neutral",
};

export interface UserRow {
  id: string;
  name: string;
  email: string;
  image: string | null;
  institutionalId: string | null;
  roles: Role[];
  department: { id: string; name: string; code: string } | null;
  /** Section of a student account (read-only here; edited in the student directory). */
  section: string | null;
  phone: string | null;
  status: AccountStatus;
  lastLoginAt: Date | null;
  createdAt: Date;
  /** True when the account owns a StudentProfile; its academic data is managed in the Student directory. */
  isStudentRecord: boolean;
}

/**
 * Incomplete profile: no role, or (unless an administrator) no department.
 * The overview count queries the same rule in `overview.ts`; keep the two in sync.
 */
export function isIncompleteProfile(user: { roles: readonly Role[]; department: unknown }): boolean {
  return user.roles.length === 0 || (!user.roles.includes("ADMINISTRATOR") && !user.department);
}

export interface DepartmentOption {
  id: string;
  name: string;
  code: string;
}

export type BulkAction = "activate" | "deactivate" | "assign_role" | "resend_invitation";
export type UserAction = "activate" | "suspend" | "deactivate" | "reset_password" | "revoke_sessions" | "resend_invitation";

export interface BulkResult {
  succeeded: number;
  failed: { id: string; label: string; reason: string }[];
}
