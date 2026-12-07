import { normalizeOrigin } from "@/lib/absolute-url";
import { env } from "@/lib/env";

/** Canonical application origin from configuration, or null if it is not a usable http(s) URL. */
export function getAppOrigin(): string | null {
  return normalizeOrigin(env.NEXT_PUBLIC_APP_URL);
}
