import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { holdsPermission, studentWhere } from "@/modules/mentoring";
import type { OverviewFilter } from "./schemas";
import { authorizeStaff } from "./scope";
import { OPEN_REVIEW_STATUSES, type ConductCaseStatus, type ConductFinding, type ConductOverview, type CountRow } from "./shared";

export interface OverviewRow {
  status: ConductCaseStatus;
  categoryId: string;
  categoryName: string;
  /** Year the incident was reported. */
  year: number;
  /** The current recorded decision, or null when none exists (the matter is still an allegation). */
  finding: ConductFinding | null;
}

/**
 * Pure aggregation. A reported incident is counted as reported, never as a finding: confirmed, not substantiated and
 * inconclusive come only from recorded decisions, so a closed case still counts under its finding. The groups overlap by
 * design (a closed, confirmed case is both "closed" and "confirmed").
 */
export function summarize(rows: OverviewRow[]): Omit<ConductOverview, "scopeLabel"> {
  const tally = (keyOf: (r: OverviewRow) => { key: string; label: string }) => {
    const buckets = new Map<string, CountRow>();
    for (const r of rows) {
      const { key, label } = keyOf(r);
      const bucket = buckets.get(key) ?? { key, label, count: 0 };
      bucket.count += 1;
      buckets.set(key, bucket);
    }
    return [...buckets.values()];
  };
  return {
    totalReported: rows.length,
    awaitingReview: rows.filter((r) => r.status === "REPORTED").length,
    underReview: rows.filter((r) => (OPEN_REVIEW_STATUSES as readonly string[]).includes(r.status)).length,
    confirmed: rows.filter((r) => r.finding === "CONFIRMED").length,
    notSubstantiated: rows.filter((r) => r.finding === "NOT_SUBSTANTIATED").length,
    inconclusive: rows.filter((r) => r.finding === "INCONCLUSIVE").length,
    closed: rows.filter((r) => r.status === "CLOSED").length,
    byCategory: tally((r) => ({ key: r.categoryId, label: r.categoryName })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    byYear: tally((r) => ({ key: String(r.year), label: String(r.year) })).sort((a, b) => b.key.localeCompare(a.key)),
  };
}

/** Restricted to institutional leadership (`conduct:statistics`). Counts only: no student, no allegation detail. */
export async function getConductOverview(actor: Actor, filter: OverviewFilter): Promise<ConductOverview> {
  await authorizeStaff(actor);
  if (!holdsPermission(actor, "conduct:statistics")) throw AppError.forbidden();
  const student = studentWhere(actor, "conduct:statistics");
  const where: Prisma.ConductCaseWhereInput = {
    AND: [
      student ? { student } : {},
      filter.departmentId ? { student: { user: { profile: { departmentId: filter.departmentId } } } } : {},
      filter.year ? { reportedAt: { gte: new Date(Date.UTC(filter.year, 0, 1)), lt: new Date(Date.UTC(filter.year + 1, 0, 1)) } } : {},
    ],
  };
  const cases = await prisma.conductCase.findMany({
    where,
    select: { status: true, categoryId: true, category: { select: { name: true } }, reportedAt: true, decisions: { orderBy: [{ decidedAt: "desc" }, { id: "desc" }], take: 1, select: { finding: true } } },
  });
  const rows: OverviewRow[] = cases.map((c) => ({ status: c.status, categoryId: c.categoryId, categoryName: c.category.name, year: c.reportedAt.getUTCFullYear(), finding: c.decisions[0]?.finding ?? null }));
  return { scopeLabel: student ? "Your department" : "All departments", ...summarize(rows) };
}
