// Demo seed configuration. Read by the demo seed only (like prisma/seed.ts, it may read process.env directly).

/** Every demo login uses this domain; it is also how demo data is recognised and removed. */
export const DEMO_DOMAIN = "demo.student360.example";
/** Demo institutional structure codes carry this prefix so they can never collide with real structure. */
export const CODE_PREFIX = "DEMO-";
export const DEMO_PASSWORD = process.env.DEMO_SEED_PASSWORD || "Student360@Demo1";
/** Anchor "today" for generated history (the seed is written against this calendar). */
export const CURRENT_AY = "2026-27";

export const email = (local: string) => `${local}@${DEMO_DOMAIN}`;

/**
 * The demo seed refuses to run against a database that is not local unless explicitly allowed, and never in
 * production. It must be started by hand; nothing in the deployment pipeline calls it.
 */
export function assertSafeEnvironment(): void {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed demo data with NODE_ENV=production.");
  }
  const url = process.env.DATABASE_URL ?? "";
  let host = "";
  try {
    host = new URL(url).hostname;
  } catch {
    throw new Error("DATABASE_URL is not set or not a valid URL.");
  }
  const local = ["localhost", "127.0.0.1", "::1", "postgres"].includes(host);
  if (!local && process.env.DEMO_SEED_ALLOW_NON_LOCAL !== "true") {
    throw new Error(`DATABASE_URL points at "${host}", which is not a local database. Set DEMO_SEED_ALLOW_NON_LOCAL=true to seed it anyway.`);
  }
}
