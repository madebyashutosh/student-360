"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { apiRequest } from "@/lib/api/client";
import type { UserAction, UserRow } from "@/modules/users/shared";

/** The fields actions need; lets other screens (e.g. the student directory) reuse the same flow. */
export type ActionTarget = Pick<UserRow, "id" | "name" | "email" | "status">;

export interface ActionSpec {
  action: UserAction;
  label: string;
  title: string;
  description: (u: ActionTarget) => string;
  confirmLabel: string;
  destructive?: boolean;
  success: string;
  /** Needs an explicit confirmation before running. */
  confirm: boolean;
}

export const USER_ACTIONS: Record<UserAction, ActionSpec> = {
  activate: {
    action: "activate",
    label: "Activate",
    title: "Activate account?",
    description: (u) => `${u.name} will be able to sign in again.`,
    confirmLabel: "Activate",
    success: "Account activated",
    confirm: false,
  },
  suspend: {
    action: "suspend",
    label: "Suspend",
    title: "Suspend account?",
    description: (u) => `${u.name} will be signed out everywhere and blocked from signing in until reactivated.`,
    confirmLabel: "Suspend",
    destructive: true,
    success: "Account suspended",
    confirm: true,
  },
  deactivate: {
    action: "deactivate",
    label: "Deactivate",
    title: "Deactivate account?",
    description: (u) => `${u.name} will be signed out everywhere and can no longer access the application.`,
    confirmLabel: "Deactivate",
    destructive: true,
    success: "Account deactivated",
    confirm: true,
  },
  reset_password: {
    action: "reset_password",
    label: "Send password reset",
    title: "Send password reset link?",
    description: (u) => `A single-use reset link will be emailed to ${u.email}. Their current password stays valid until they use it.`,
    confirmLabel: "Send link",
    success: "Password reset link sent",
    confirm: true,
  },
  revoke_sessions: {
    action: "revoke_sessions",
    label: "Revoke sessions",
    title: "Revoke all active sessions?",
    description: (u) => `${u.name} will be signed out on every device.`,
    confirmLabel: "Revoke sessions",
    destructive: true,
    success: "Sessions revoked",
    confirm: true,
  },
  resend_invitation: {
    action: "resend_invitation",
    label: "Resend invitation",
    title: "Resend invitation?",
    description: (u) => `A new invitation link will be sent to ${u.email}. Earlier links stop working.`,
    confirmLabel: "Resend",
    success: "Invitation sent",
    confirm: false,
  },
};

/** Which single-user actions make sense for the account's current status. */
export function availableActions(user: ActionTarget): UserAction[] {
  switch (user.status) {
    case "ACTIVE":
      return ["reset_password", "revoke_sessions", "suspend", "deactivate"];
    case "INVITED":
    case "PENDING_ACTIVATION":
      return ["resend_invitation", "deactivate"];
    case "SUSPENDED":
    case "DEACTIVATED":
      return ["activate"];
  }
}

/** Runs a single-user action, asking for confirmation when the action is sensitive. */
export function useUserAction() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [target, setTarget] = useState<{ user: ActionTarget; spec: ActionSpec } | null>(null);

  async function run(user: ActionTarget, spec: ActionSpec) {
    setPending(true);
    try {
      await apiRequest(`/api/v1/admin/users/${user.id}/actions`, "POST", { action: spec.action });
      toast.success(spec.success);
      setTarget(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    } finally {
      setPending(false);
    }
  }

  function request(user: ActionTarget, action: UserAction) {
    const spec = USER_ACTIONS[action];
    if (spec.confirm) setTarget({ user, spec });
    else void run(user, spec);
  }

  const dialog = (
    <ConfirmDialog
      open={!!target}
      onOpenChange={(v) => !v && setTarget(null)}
      title={target?.spec.title ?? ""}
      description={target ? target.spec.description(target.user) : ""}
      confirmLabel={target?.spec.confirmLabel ?? ""}
      destructive={target?.spec.destructive}
      pending={pending}
      onConfirm={() => target && void run(target.user, target.spec)}
    />
  );

  return { request, dialog };
}
