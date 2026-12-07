import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { loginUrl } from "@/lib/auth/callback-url";

const PUBLIC_PREFIXES = ["/login", "/forgot-password", "/reset-password", "/auth", "/design-system"];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Optimistic gate only: redirects requests that carry no session cookie. It cannot prove the
 * session is valid, so every page and API still validates the session and authorizes on the server.
 * Also forwards the requested path so server code can build `callbackUrl` redirects.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (!isPublic(pathname) && !getSessionCookie(request)) {
    const search = new URLSearchParams(searchParams);
    search.delete("_rsc");
    const query = search.toString();
    const target = loginUrl(query ? `${pathname}?${query}` : pathname);
    return NextResponse.redirect(new URL(target, request.url));
  }

  const headers = new Headers(request.headers);
  const forwarded = new URLSearchParams(searchParams);
  forwarded.delete("_rsc");
  const query = forwarded.toString();
  headers.set("x-pathname", query ? `${pathname}?${query}` : pathname);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
