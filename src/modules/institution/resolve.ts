import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";

type Db = Prisma.TransactionClient;

export interface AssignmentValues {
  departmentId: string | null;
  batch: string | null;
  division: string | null;
  semester: number | null;
}

export interface ResolvedAssignment {
  batch: string | null;
  batchId: string | null;
  division: string | null;
  divisionId: string | null;
  semester: number | null;
}

const named = (value: string) => ({ equals: value.trim(), mode: "insensitive" as const });

export async function assertDepartmentUsable(db: Db, departmentId: string): Promise<void> {
  const dept = await db.department.findUnique({ where: { id: departmentId }, select: { isActive: true, name: true, school: { select: { isActive: true, name: true } } } });
  if (!dept) throw AppError.validation("Department not found");
  if (!dept.isActive) throw AppError.validation(`Department ${dept.name} is inactive and cannot be used for new assignments`);
  if (dept.school && !dept.school.isActive) throw AppError.validation(`School ${dept.school.name} is inactive and cannot be used for new assignments`);
}

/** A batch of the department, by name. Inactive batches only pass when `allowInactive` is set (unchanged history). */
export async function findBatch(db: Db, departmentId: string, name: string, allowInactive = false) {
  const batch = await db.batch.findFirst({ where: { departmentId, name: named(name) } });
  if (!batch) throw AppError.validation(`Batch "${name}" is not configured for this department`);
  if (!batch.isActive && !allowInactive) throw AppError.validation(`Batch "${batch.name}" is inactive and cannot be used for new assignments`);
  return batch;
}

/** A semester the department has configured. Number-only: students, subjects and exams keep plain numbers for history. */
export async function assertSemesterConfigured(db: Db, departmentId: string, semester: number, allowInactive = false): Promise<void> {
  const row = await db.semester.findUnique({ where: { departmentId_number: { departmentId, number: semester } } });
  if (!row) throw AppError.validation(`Semester ${semester} is not configured for this department`);
  if (!row.isActive && !allowInactive) throw AppError.validation(`${row.name} is inactive and cannot be used for new assignments`);
}

/**
 * Validates a student's department / batch / division / semester against the configured structure and
 * returns the canonical names and ids to store. Values that are unchanged from `previous` are allowed to
 * refer to entities that were deactivated since (or that predate the structure), so editing an unrelated
 * field never fails; anything new must exist, be active and belong to its parent.
 */
export async function resolveAssignment(
  db: Db,
  next: AssignmentValues,
  previous?: AssignmentValues & { batchId: string | null; divisionId: string | null },
): Promise<ResolvedAssignment> {
  const sameDept = !!previous && previous.departmentId === next.departmentId;
  if (next.departmentId && !sameDept) await assertDepartmentUsable(db, next.departmentId);

  let batch: string | null = null;
  let batchId: string | null = null;
  if (next.batch) {
    const unchanged = sameDept && previous?.batch === next.batch;
    if (!next.departmentId) {
      if (!unchanged) throw AppError.validation("Choose a department before a batch");
      batch = next.batch;
      batchId = previous?.batchId ?? null;
    } else {
      const found = unchanged
        ? await db.batch.findFirst({ where: { departmentId: next.departmentId, name: named(next.batch) } })
        : await findBatch(db, next.departmentId, next.batch);
      batch = found?.name ?? next.batch;
      batchId = found?.id ?? null;
    }
  }

  let division: string | null = null;
  let divisionId: string | null = null;
  if (next.division) {
    if (!next.batch) throw AppError.validation("Choose a batch before a division");
    const unchanged = sameDept && previous?.batch === next.batch && previous?.division === next.division;
    if (!batchId) {
      if (!unchanged) throw AppError.validation(`Batch "${next.batch}" is not configured, so a division cannot be assigned`);
      division = next.division;
    } else {
      const found = await db.division.findFirst({ where: { batchId, name: named(next.division) } });
      if (!found && !unchanged) throw AppError.validation(`Division "${next.division}" does not exist in batch ${batch}`);
      if (found && !found.isActive && !unchanged) throw AppError.validation(`Division "${found.name}" is inactive and cannot be used for new assignments`);
      division = found?.name ?? next.division;
      divisionId = found?.id ?? null;
    }
  }

  if (next.semester !== null) {
    const unchanged = sameDept && previous?.semester === next.semester;
    if (!next.departmentId) {
      if (!unchanged) throw AppError.validation("Choose a department before a semester");
    } else if (!unchanged) {
      await assertSemesterConfigured(db, next.departmentId, next.semester);
    }
  }

  return { batch, batchId, division, divisionId, semester: next.semester };
}
