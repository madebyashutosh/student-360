import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import type { OverviewFilter } from "./schemas";
import { and, authorizeList, readScope } from "./scope";
import type { CountRow, RecognitionOverview } from "./shared";

export interface OverviewRow {
  studentId: string;
  categoryId: string;
  categoryName: string;
  departmentId: string | null;
  departmentName: string | null;
  batch: number;
  year: number;
}

/** Pure aggregation over active recognitions. Several recognitions of one student count separately, but only once as a recognized student. */
export function summarize(rows: OverviewRow[]): Omit<RecognitionOverview, "scopeLabel"> {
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
  const byCount = (a: CountRow, b: CountRow) => b.count - a.count || a.label.localeCompare(b.label);
  const byCategory = tally((r) => ({ key: r.categoryId, label: r.categoryName })).sort(byCount);
  return {
    total: rows.length,
    recognizedStudents: new Set(rows.map((r) => r.studentId)).size,
    byCategory,
    byDepartment: tally((r) => ({ key: r.departmentId ?? "none", label: r.departmentName ?? "No department" })).sort(byCount),
    byBatch: tally((r) => ({ key: String(r.batch), label: `Batch ${r.batch}` })).sort((a, b) => b.key.localeCompare(a.key)),
    byYear: tally((r) => ({ key: String(r.year), label: String(r.year) })).sort((a, b) => b.key.localeCompare(a.key)),
    topCategories: byCategory.slice(0, 5),
  };
}

/** Statistics are computed from the active recognitions the viewer is allowed to read. Students have no institutional view. */
export async function getRecognitionOverview(actor: Actor, filter: OverviewFilter): Promise<RecognitionOverview> {
  const scoped = await authorizeList(actor);
  if (actor.roles.every((r) => r === "STUDENT")) throw AppError.forbidden();
  const where = and<Prisma.StudentRecognitionWhereInput>(
    readScope(scoped),
    { status: "ACTIVE" },
    filter.departmentId ? { student: { user: { profile: { departmentId: filter.departmentId } } } } : undefined,
    filter.admissionYear ? { student: { admissionYear: filter.admissionYear } } : undefined,
    filter.year ? { recognitionDate: { gte: new Date(Date.UTC(filter.year, 0, 1)), lt: new Date(Date.UTC(filter.year + 1, 0, 1)) } } : undefined,
  );
  const records = await prisma.studentRecognition.findMany({
    where,
    select: {
      studentId: true,
      categoryId: true,
      category: { select: { name: true } },
      recognitionDate: true,
      student: { select: { admissionYear: true, user: { select: { profile: { select: { departmentId: true, department: { select: { name: true } } } } } } } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  });
  const rows: OverviewRow[] = records.map((r) => ({
    studentId: r.studentId,
    categoryId: r.categoryId,
    categoryName: r.category.name,
    departmentId: r.student.user.profile?.departmentId ?? null,
    departmentName: r.student.user.profile?.department?.name ?? null,
    batch: r.student.admissionYear,
    year: r.recognitionDate.getUTCFullYear(),
  }));
  return { scopeLabel: readScope(scoped).AND && (readScope(scoped).AND as Prisma.StudentRecognitionWhereInput[])[0]?.student === undefined ? "All students" : "Your scope", ...summarize(rows) };
}
