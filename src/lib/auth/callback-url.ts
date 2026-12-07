const BLOCKED_PREFIXES = ["/login", "/auth", "/api", "/forgot-password", "/reset-password"];

/**
 * Returns a same-origin relative path that is safe to redirect to, or null.
 * Rejects absolute / protocol-relative URLs, backslash tricks, control characters
 * and auth pages (avoids redirect loops). Never trust the raw `callbackUrl`.
 */
export function sanitizeCallbackUrl(raw: string | null | undefined): string | null {
  if (!raw || raw.length > 2000) return null;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;

  let url: URL;
  try {
    url = new URL(raw, "http://callback.invalid");
  } catch {
    return null;
  }
  if (url.origin !== "http://callback.invalid") return null;
  if (BLOCKED_PREFIXES.some((p) => url.pathname === p || url.pathname.startsWith(`${p}/`))) return null;

  return `${url.pathname}${url.search}`;
}

/** Builds the login URL that preserves where the user was heading. */
export function loginUrl(callbackPath?: string | null, reason?: "expired" | "disabled"): string {
  const params = new URLSearchParams();
  const safe = sanitizeCallbackUrl(callbackPath);
  if (safe && safe !== "/") params.set("callbackUrl", safe);
  if (reason) params.set("reason", reason);
  const query = params.toString();
  return query ? `/login?${query}` : "/login";
}
