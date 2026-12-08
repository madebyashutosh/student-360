import { headers } from "next/headers";
import { getAuth } from "./auth";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";

/** Authentication: returns the validated Better Auth session or null. */
export async function getSession() {
  // headers() first: opts the caller into dynamic rendering before env is read.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
}

export type ActorResult =
  | { state: "anonymous" }
  | { state: "disabled" }
  | { state: "ok"; actor: Actor };

/**
 * Resolves the caller from the session and the database (never from client input).
 * Roles and account status are read fresh, so a deactivation or role change applies
 * to the very next request.
 */
export async function resolveActor(): Promise<ActorResult> {
  const session = await getSession();
  if (!session) return { state: "anonymous" };

  const [profile, userRoles] = await Promise.all([
    prisma.userProfile.findUnique({
      where: { userId: session.user.id },
      select: { status: true, departmentId: true },
    }),
    prisma.userRole.findMany({ where: { userId: session.user.id }, select: { role: true } }),
  ]);
  if (profile?.status !== "ACTIVE") return { state: "disabled" };

  return {
    state: "ok",
    actor: {
      userId: session.user.id,
      name: session.user.name,
      email: session.user.email,
      image: session.user.image ?? null,
      roles: userRoles.map((r) => r.role),
      departmentIds: profile.departmentId ? [profile.departmentId] : [],
    },
  };
}

/**
 * Authentication + actor construction. Throws UNAUTHENTICATED when signed out and
 * FORBIDDEN when the account is not active. Authorization is separate: pass the
 * result to `authorize()` / `authorizeModule()` in services. Further scope data
 * (studentId, assignedStudentIds) is added by the owning modules as they are built.
 */
export async function requireActor(): Promise<Actor> {
  const result = await resolveActor();
  if (result.state === "anonymous") throw AppError.unauthenticated();
  if (result.state === "disabled") throw AppError.forbidden("This account is not active");
  return result.actor;
}
