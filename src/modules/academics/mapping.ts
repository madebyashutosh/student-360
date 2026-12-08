import type { Prisma } from "@/generated/prisma/client";

// Compared by id when both sides have one, so renaming a batch or division creates no history row.
const sameLabel = (a: string | null, b: string | null, la: string | null, lb: string | null) => (a && b ? a === b : la === lb);

/**
 * Keeps the institutional mapping history in step with the student's current department, batch,
 * division and semester. A change closes the open row and opens a new one; nothing is overwritten.
 * Idempotent, so it is safe to call after every student write.
 */
export async function syncStudentMapping(tx: Prisma.TransactionClient, studentId: string): Promise<void> {
  const student = await tx.studentProfile.findUnique({
    where: { userId: studentId },
    select: { batch: true, batchId: true, division: true, divisionId: true, semester: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) return;
  const current = {
    departmentId: student.user.profile?.departmentId ?? null,
    batch: student.batch,
    batchId: student.batchId,
    division: student.division,
    divisionId: student.divisionId,
    semester: student.semester,
  };
  const open = await tx.studentAcademicMapping.findFirst({ where: { studentId, effectiveTo: null }, orderBy: { effectiveFrom: "desc" } });
  if (open && open.departmentId === current.departmentId && sameLabel(open.batchId, current.batchId, open.batch, current.batch) && sameLabel(open.divisionId, current.divisionId, open.division, current.division) && open.semester === current.semester) {
    return;
  }
  const now = new Date();
  if (open) await tx.studentAcademicMapping.update({ where: { id: open.id }, data: { effectiveTo: now } });
  await tx.studentAcademicMapping.create({ data: { studentId, ...current, effectiveFrom: now } });
}
