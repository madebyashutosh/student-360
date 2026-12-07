/**
 * Pure URL helpers for shareable links (client-safe: no env access).
 * The origin always comes from configuration, never from a hardcoded domain.
 */

/** Reduces a configured URL to a bare `scheme://host[:port]` origin (no path, no trailing slash). */
export function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === "http:" || url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}

/**
 * Builds a complete, shareable URL for an in-app path. Query strings are always dropped so callback
 * parameters or tokens can never leak into a copied link; an in-page `#fragment` is kept.
 * Returns null when the origin or path is not usable.
 */
export function buildAbsoluteUrl(origin: string | null | undefined, path: string): string | null {
  const base = normalizeOrigin(origin);
  if (!base) return null;
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return null;

  const hashAt = path.indexOf("#");
  const hash = hashAt >= 0 ? path.slice(hashAt + 1) : "";
  const beforeHash = hashAt >= 0 ? path.slice(0, hashAt) : path;
  const pathname = beforeHash.split("?")[0].replace(/\/{2,}/g, "/");
  const trimmed = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;

  const url = new URL(trimmed, base);
  if (hash) url.hash = hash;
  return url.toString();
}
