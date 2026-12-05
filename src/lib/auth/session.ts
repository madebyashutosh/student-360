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

/**
 * Authentication + actor construction. Throws UNAUTHENTICATED when signed out.
 * Authorization is separate: pass the result to `authorize()` / `can()` in services.
 * Scope data (studentId, departmentIds, assignedStudentIds) is added by the
 * owning modules as they are built.
 */
export async function requireActor(): Promise<Actor> {
  const session = await getSession();
  if (!session) throw AppError.unauthenticated();

  const userRoles = await prisma.userRole.findMany({
    where: { userId: session.user.id },
    select: { role: true },
  });

  return { userId: session.user.id, roles: userRoles.map((r) => r.role) };
}
