import { headers } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";
import { loginUrl } from "@/lib/auth/callback-url";
import { getAuth } from "@/lib/auth/auth";
import { resolveActor } from "@/lib/auth/session";

/**
 * Clears the session of an account that is no longer active (used by page guards).
 * Does nothing for healthy sessions, so it cannot be abused to force a sign-out.
 */
export async function GET(request: NextRequest) {
  const result = await resolveActor();
  if (result.state === "disabled") {
    await getAuth().api.signOut({ headers: await headers() });
  }
  const reason = result.state === "disabled" ? "disabled" : undefined;
  return NextResponse.redirect(new URL(loginUrl(null, reason), request.url));
}
