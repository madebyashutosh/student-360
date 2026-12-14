import type { Prisma } from "@/generated/prisma/client";

/**
 * Keeps the institutional mapping history in step with the student's current department, section
 * and semester. A change closes the open row and opens a new one; nothing is overwritten.
 * Idempotent, so it is safe to call after every student write.
 */
export async function syncStudentMapping(tx: Prisma.TransactionClient, studentId: string): Promise<void> {
  const student = await tx.studentProfile.findUnique({
    where: { userId: studentId },
    select: { sectionId: true, semester: true, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  if (!student) return;
  const current = {
    departmentId: student.user.profile?.departmentId ?? null,
    sectionId: student.sectionId,
    semester: student.semester,
  };
  const open = await tx.studentAcademicMapping.findFirst({ where: { studentId, effectiveTo: null }, orderBy: { effectiveFrom: "desc" } });
  if (open && open.departmentId === current.departmentId && open.sectionId === current.sectionId && open.semester === current.semester) {
    return;
  }
  const now = new Date();
  if (open) await tx.studentAcademicMapping.update({ where: { id: open.id }, data: { effectiveTo: now } });
  await tx.studentAcademicMapping.create({ data: { studentId, ...current, effectiveFrom: now } });
}
