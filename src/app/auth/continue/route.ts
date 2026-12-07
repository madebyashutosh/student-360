import { NextResponse, type NextRequest } from "next/server";
import { loginUrl, sanitizeCallbackUrl } from "@/lib/auth/callback-url";
import { resolveActor } from "@/lib/auth/session";
import { canAccessPath, homeForRoles } from "@/modules/access";

/**
 * Post-login router. The destination is decided here, on the server, from the user's real
 * roles: the validated callbackUrl when the user may open it, otherwise their role dashboard.
 */
export async function GET(request: NextRequest) {
  const result = await resolveActor();
  if (result.state === "anonymous") return NextResponse.redirect(new URL(loginUrl(), request.url));
  if (result.state === "disabled") {
    return NextResponse.redirect(new URL("/auth/logout?reason=disabled", request.url));
  }

  const callback = sanitizeCallbackUrl(request.nextUrl.searchParams.get("callbackUrl"));
  const allowed =
    callback && callback !== "/" && (await canAccessPath(result.actor, new URL(callback, request.url).pathname));
  const destination = allowed && callback ? callback : homeForRoles(result.actor.roles);
  return NextResponse.redirect(new URL(destination, request.url));
}
