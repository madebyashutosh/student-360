import "dotenv/config";
import { prisma } from "@/lib/db/prisma";
import { getAuth } from "@/lib/auth/auth";
import type { Actor, Role } from "@/lib/permissions/types";
import { DEMO_DOMAIN, DEMO_PASSWORD } from "./config";

export { prisma };

/** Per-entity counters for the final summary. */
export const stats = new Map<string, { created: number; existing: number }>();
const bucket = (key: string) => {
  let row = stats.get(key);
  if (!row) stats.set(key, (row = { created: 0, existing: 0 }));
  return row;
};
export const created = (key: string, n = 1) => void (bucket(key).created += n);
export const existing = (key: string, n = 1) => void (bucket(key).existing += n);

export const failures: string[] = [];
const noise = (s: string) => s.replace(/\s+/g, " ").slice(0, 220);

/** Runs one step; a failure is reported and the seed continues, so one bad record never aborts the run. */
export async function attempt<T>(label: string, fn: () => Promise<T>): Promise<T | undefined> {
  try {
    return await fn();
  } catch (err) {
    failures.push(`${label}: ${noise(err instanceof Error ? err.message : String(err))}`);
    return undefined;
  }
}

export function log(message: string) {
  console.log(message);
}

// ---- deterministic randomness ----
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const hashSeed = (s: string) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);

// ---- accounts and actors ----
let passwordHash: Promise<string> | undefined;
export async function demoPasswordHash(): Promise<string> {
  passwordHash ??= getAuth().$context.then((c) => c.password.hash(DEMO_PASSWORD));
  return passwordHash;
}

/** Marks the account ACTIVE and gives it the demo password, using Better Auth's own hashing. */
export async function activateAccount(userId: string): Promise<void> {
  const hash = await demoPasswordHash();
  await prisma.userProfile.update({ where: { userId }, data: { status: "ACTIVE", activatedAt: new Date() } });
  await prisma.account.updateMany({ where: { userId, providerId: "credential" }, data: { password: hash } });
}

const actorCache = new Map<string, Actor>();
/** Builds the same Actor the request layer builds, from the stored user. */
export async function actorFor(emailAddress: string): Promise<Actor> {
  const hit = actorCache.get(emailAddress);
  if (hit) return hit;
  const user = await prisma.user.findUnique({
    where: { email: emailAddress },
    select: { id: true, name: true, email: true, roles: { select: { role: true } }, profile: { select: { departmentId: true } } },
  });
  if (!user) throw new Error(`Demo account ${emailAddress} does not exist`);
  const roles = user.roles.map((r) => r.role) as Role[];
  const actor: Actor = {
    userId: user.id,
    name: user.name,
    email: user.email,
    roles,
    departmentIds: user.profile?.departmentId ? [user.profile.departmentId] : [],
    ...(roles.includes("STUDENT") ? { studentId: user.id } : {}),
  };
  actorCache.set(emailAddress, actor);
  return actor;
}
export const forgetActors = () => actorCache.clear();

export const isDemoEmail = (value: string) => value.endsWith(`@${DEMO_DOMAIN}`);

// ---- synthetic files (no real content) ----
const pdf = (title: string) =>
  Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 1/Kids[3 0 R]>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]>>endobj\n% Synthetic demo document: ${title}. Not a real record.\ntrailer<</Root 1 0 R>>\n%%EOF\n`);
export const demoFile = (fileName: string, title: string) => ({ bytes: pdf(title), contentType: "application/pdf", fileName });

export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (iso: string, days: number) => isoDate(new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86400000));
/** Moves a Saturday or Sunday to the following Monday. */
export function weekday(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return day === 6 ? addDays(iso, 2) : day === 0 ? addDays(iso, 1) : iso;
}
export const TODAY = isoDate(new Date());

// ---- simulated clock ----
// Historical workflow steps (planning a past semester, completing a lecture that was taught last March) go through the real
// services, which stamp "now". Running them under a fixed clock at the day the step happened gives the stored rows, audit
// entries and change history their true historical timestamps instead of the moment the seed ran.
const RealDate = Date;
let frozenAt: number | null = null;
class SimulatedDate extends RealDate {
  constructor(...args: unknown[]) {
    if (args.length === 0 && frozenAt !== null) super(frozenAt);
    else super(...(args as []));
  }
  static now() {
    return frozenAt ?? RealDate.now();
  }
}

/** Minutes after midnight (India time) of the current moment. */
export const nowMinutesIst = () => {
  const ist = new RealDate(RealDate.now() + 330 * 60000);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
};

/**
 * Runs `fn` as if it were `minutesIst` minutes into the calendar day `iso` (India time). Days that are not in the past
 * run on the real clock, so the seed never invents timestamps in the future.
 */
export async function atTime<T>(iso: string, minutesIst: number, fn: () => Promise<T>): Promise<T> {
  if (iso >= TODAY || frozenAt !== null) return fn();
  const [y, m, d] = iso.split("-").map(Number);
  frozenAt = RealDate.UTC(y, m - 1, d, 0, minutesIst - 330, 0);
  globalThis.Date = SimulatedDate as DateConstructor;
  try {
    return await fn();
  } finally {
    globalThis.Date = RealDate;
    frozenAt = null;
  }
}
