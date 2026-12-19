import { redirect } from "next/navigation";
import type { Actor } from "@/lib/permissions/types";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities, type ConductCapabilities } from "@/modules/conduct";

export type ConductPageContext = { actor: Actor; caps: ConductCapabilities };

async function context(): Promise<ConductPageContext> {
  const actor = await requireModulePage("conduct", "VIEW");
  return { actor, caps: await getCapabilities(actor) };
}

/** Confidential staff pages. Student accounts are sent to the matters shared with them; everyone else needs staff access. */
export async function requireStaffPage(): Promise<ConductPageContext> {
  const ctx = await context();
  if (ctx.caps.student) redirect("/conduct/my-cases");
  if (!ctx.caps.cases) return denyAccess();
  return ctx;
}

export async function requireReportPage(): Promise<ConductPageContext> {
  const ctx = await requireStaffPage();
  if (!ctx.caps.report) return denyAccess();
  return ctx;
}

export async function requireStatisticsPage(): Promise<ConductPageContext> {
  const ctx = await requireStaffPage();
  if (!ctx.caps.statistics) return denyAccess();
  return ctx;
}

export async function requireConfigurePage(): Promise<ConductPageContext> {
  const ctx = await requireStaffPage();
  if (!ctx.caps.configure) return denyAccess();
  return ctx;
}

/** The student's own page: only matters the institution has shared with them. */
export async function requireStudentPage(): Promise<ConductPageContext> {
  const ctx = await context();
  if (!ctx.caps.student) redirect("/conduct");
  return ctx;
}
