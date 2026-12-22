import { env } from "@/lib/env";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { getAuth } from "./auth";

/**
 * Demo walkthrough: one-click sign-in from /login and "Switch demo user". Both sign in through the real Better Auth flow
 * (a new server-side session, new cookie, roles re-read on the next request); nothing is faked on the client and the
 * password never reaches the browser. Publicly available by design (hackathon
 * evaluators); it is limited to the fixed, fictional demo accounts below.
 * Only accounts on the fixed list below can be targeted; switching also needs a current demo-account session.
 */
export const DEMO_DOMAIN = "demo.student360.example";
const DEFAULT_PASSWORD = "Student360@Demo1";

export interface DemoPersona {
  email: string;
  label: string;
  description: string;
}

const persona = (local: string, label: string, description: string): DemoPersona => ({ email: `${local}@${DEMO_DOMAIN}`, label, description });

export const DEMO_PERSONAS: readonly DemoPersona[] = [
  persona("admin", "Administrator", "Aditi Kulkarni · institution-wide"),
  persona("hod.cse", "HoD / Dean", "Dr. Suresh Iyer · Computer Science"),
  persona("faculty1.cse", "Teacher / Faculty", "Dr. Meenakshi Raman · Computer Science"),
  persona("mentor1.cse", "Mentor", "Prof. Deepa Venkatesh · assigned mentees"),
  persona("exam.cse", "Examination staff", "Ramesh Pawar · Computer Science"),
  persona("events1", "Events coordinator", "Aditya Rao"),
  persona("placement1", "Placement staff", "Neha Kapadia"),
  persona("aarav.sharma", "Student (high performer)", "Aarav Sharma · DS23-BTCSE-A01"),
  persona("kabir.rathore", "Student (at risk)", "Kabir Rathore · DS24-BTECE-A03"),
  persona("ishita.nair", "Student (placed)", "Ishita Nair · DS22-BTCSE-A01"),
  persona("meera.iyer", "Student (pending verification)", "Meera Iyer · DS24-BTCSE-B02"),
  persona("coordinator.cse", "Academic coordinator", "Dr. Leela Chandran · Computer Science"),
];

/** Personas offered on /login. */
export function demoLoginOptions(): { personas: readonly DemoPersona[] } {
  return { personas: DEMO_PERSONAS };
}

export const demoPassword = (): string => env.DEMO_SEED_PASSWORD ?? DEFAULT_PASSWORD;

/** Signs a visitor in as a listed demo persona; returns the Set-Cookie headers to forward. */
export async function signInDemoUser(targetEmail: string): Promise<string[]> {
  const target = DEMO_PERSONAS.find((p) => p.email === targetEmail);
  if (!target) throw AppError.forbidden("That account is not available for the demo");
  const response = await getAuth().api.signInEmail({ body: { email: target.email, password: demoPassword() }, asResponse: true });
  if (!response.ok) throw AppError.validation("Could not sign in as that demo account. The demo data may not be seeded.");
  return response.headers.getSetCookie();
}

export const isDemoEmail = (email: string | undefined | null): boolean => !!email && email.toLowerCase().endsWith(`@${DEMO_DOMAIN}`);

/** The menu is offered only while signed in as a demo account. */
export function demoSwitchAvailable(currentEmail: string | undefined | null): boolean {
  return isDemoEmail(currentEmail);
}

/** Personas that exist and are active in this database. */
export async function listDemoTargets(currentEmail: string | undefined | null): Promise<DemoPersona[]> {
  if (!demoSwitchAvailable(currentEmail)) return [];
  const rows = await prisma.user.findMany({
    where: { email: { in: DEMO_PERSONAS.map((p) => p.email) }, profile: { status: "ACTIVE" } },
    select: { email: true },
  });
  const present = new Set(rows.map((r) => r.email));
  return DEMO_PERSONAS.filter((p) => present.has(p.email));
}

/** Replaces the caller's session with a new one for `targetEmail`; returns the Set-Cookie headers to forward. */
export async function switchDemoUser(requestHeaders: Headers, currentEmail: string | undefined | null, targetEmail: string): Promise<string[]> {
  if (!demoSwitchAvailable(currentEmail)) throw AppError.notFound();
  const target = DEMO_PERSONAS.find((p) => p.email === targetEmail);
  if (!target) throw AppError.forbidden("That account is not available for switching");
  const auth = getAuth();
  // End the current session first so it cannot linger server-side; its cookie is replaced by the new one below.
  await auth.api.signOut({ headers: requestHeaders });
  const response = await auth.api.signInEmail({
    body: { email: target.email, password: demoPassword() },
    asResponse: true,
  });
  if (!response.ok) throw AppError.validation("Could not sign in as that demo account. Seed it with npm run db:seed:demo.");
  return response.headers.getSetCookie();
}
