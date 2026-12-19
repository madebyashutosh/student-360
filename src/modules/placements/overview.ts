import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { and, authorizeList, readScope } from "./scope";
import type { OverviewFilter } from "./schemas";
import {
  PLACEMENT_STATUSES,
  VERIFICATION_STATUSES,
  isPlacedRecord,
  type CountRow,
  type PlacementOverview,
  type PlacementStatus,
  type PlacementVerificationStatus,
} from "./shared";

export interface OverviewRow {
  studentId: string;
  companyKey: string;
  companyName: string;
  offerYear: number;
  status: PlacementStatus;
  verificationStatus: PlacementVerificationStatus;
  departmentId: string | null;
  departmentName: string | null;
}

/**
 * Pure aggregation. `records` counts every record; `students` counts distinct students who are placed (hold at least
 * one offer that is not declined, withdrawn or rejected), so several offers to one student never inflate it.
 */
export function summarize(rows: OverviewRow[]): Omit<PlacementOverview, "scopeLabel"> {
  const placedStudents = new Set<string>();
  const tally = (keyOf: (r: OverviewRow) => { key: string; label: string }) => {
    const buckets = new Map<string, { row: CountRow; students: Set<string> }>();
    for (const r of rows) {
      const { key, label } = keyOf(r);
      const bucket = buckets.get(key) ?? { row: { key, label, records: 0, students: 0 }, students: new Set<string>() };
      bucket.row.records += 1;
      if (isPlacedRecord(r)) bucket.students.add(r.studentId);
      buckets.set(key, bucket);
    }
    return [...buckets.values()].map(({ row, students }) => ({ ...row, students: students.size }));
  };
  for (const r of rows) if (isPlacedRecord(r)) placedStudents.add(r.studentId);

  const count = <K extends string>(keys: readonly K[], pick: (r: OverviewRow) => K) => keys.map((k) => ({ key: k, count: rows.filter((r) => pick(r) === k).length }));
  const byCount = (a: CountRow, b: CountRow) => b.records - a.records || a.label.localeCompare(b.label);

  return {
    totalRecords: rows.length,
    placedStudents: placedStudents.size,
    verifiedRecords: rows.filter((r) => r.verificationStatus === "VERIFIED").length,
    pendingRecords: rows.filter((r) => r.verificationStatus === "PENDING").length,
    verification: count(VERIFICATION_STATUSES, (r) => r.verificationStatus).map((c) => ({ status: c.key, count: c.count })),
    byStatus: count(PLACEMENT_STATUSES, (r) => r.status).map((c) => ({ status: c.key, count: c.count })),
    byYear: tally((r) => ({ key: String(r.offerYear), label: String(r.offerYear) })).sort((a, b) => b.key.localeCompare(a.key)),
    byDepartment: tally((r) => ({ key: r.departmentId ?? "none", label: r.departmentName ?? "No department" })).sort(byCount),
    byCompany: tally((r) => ({ key: r.companyKey, label: r.companyName })).sort(byCount),
  };
}

/** Statistics are computed from the records the viewer is allowed to read; package details never enter them. */
export async function getPlacementOverview(actor: Actor, filter: OverviewFilter): Promise<PlacementOverview> {
  const scoped = await authorizeList(actor);
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
  const where = and<Prisma.PlacementRecordWhereInput>(
    readScope(scoped),
    filter.departmentId ? { student: { user: { profile: { departmentId: filter.departmentId } } } } : undefined,
    filter.admissionYear ? { student: { admissionYear: filter.admissionYear } } : undefined,
    filter.offerYear ? { offerYear: filter.offerYear } : undefined,
  );
  const records = await prisma.placementRecord.findMany({
    where,
    select: {
      studentId: true,
      companyKey: true,
      companyName: true,
      offerYear: true,
      status: true,
      verificationStatus: true,
      student: { select: { user: { select: { profile: { select: { departmentId: true, department: { select: { name: true } } } } } } } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const rows: OverviewRow[] = records.map((r) => ({
    studentId: r.studentId,
    companyKey: r.companyKey,
    companyName: r.companyName,
    offerYear: r.offerYear,
    status: r.status,
    verificationStatus: r.verificationStatus,
    departmentId: r.student.user.profile?.departmentId ?? null,
    departmentName: r.student.user.profile?.department?.name ?? null,
  }));
  // Spelling variants share a key; show the first-entered spelling.
  const names = new Map<string, string>();
  for (const r of rows) if (!names.has(r.companyKey)) names.set(r.companyKey, r.companyName);
  for (const r of rows) r.companyName = names.get(r.companyKey) ?? r.companyName;

  const unrestricted = readScope(scoped).student === undefined;
  return {
    scopeLabel: unrestricted ? "All students" : "Your department",
    ...summarize(rows),
  };
}
