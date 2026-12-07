import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { getSessionCookie } from "better-auth/cookies";
import { loginUrl } from "@/lib/auth/callback-url";
import { resolveActor } from "@/lib/auth/session";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "./service";
import type { ModuleAction, Role } from "./shared";

/**
 * Page-level guards. Layouts do not re-run on client navigation, so every protected page
 * must call one of these itself. They are the server-side authority; hiding links is UX only.
 */
export async function requirePageActor(): Promise<Actor> {
  const result = await resolveActor();
  if (result.state === "ok") return result.actor;

  const requestHeaders = await headers();
  if (result.state === "disabled") redirect("/auth/logout?reason=disabled");
  // A leftover cookie with no valid session means the session expired or was revoked.
  const hadCookie = !!getSessionCookie(requestHeaders);
  redirect(loginUrl(requestHeaders.get("x-pathname"), hadCookie ? "expired" : undefined));
}

/** Sends the user to the explanatory page, remembering which path they attempted. */
export async function denyAccess(): Promise<never> {
  const attempted = (await headers()).get("x-pathname");
  redirect(attempted ? `/access-denied?from=${encodeURIComponent(attempted)}` : "/access-denied");
}

export async function requireModulePage(moduleKey: string, action: ModuleAction = "VIEW"): Promise<Actor> {
  const actor = await requirePageActor();
  if (!(await canAccessModule(actor, moduleKey, action))) return denyAccess();
  return actor;
}

/** A role dashboard needs both the role and the Dashboard module's VIEW permission. */
export async function requireRoleDashboard(role: Role): Promise<Actor> {
  const actor = await requirePageActor();
  if (!actor.roles.includes(role) || !(await canAccessModule(actor, "dashboard", "VIEW"))) {
    return denyAccess();
  }
  return actor;
}
