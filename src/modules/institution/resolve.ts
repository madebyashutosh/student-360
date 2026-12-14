import type { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/errors/app-error";

type Db = Prisma.TransactionClient;

export interface AssignmentValues {
  departmentId: string | null;
  sectionId: string | null;
  admissionYear: number;
  semester: number | null;
}

export type PreviousAssignment = AssignmentValues;

/** Section and program to store for the student; the program is always derived from the section. */
export interface ResolvedAssignment {
  sectionId: string | null;
  programId: string | null;
  semester: number | null;
}

export async function assertDepartmentUsable(db: Db, departmentId: string): Promise<void> {
  const dept = await db.department.findUnique({ where: { id: departmentId }, select: { isActive: true, name: true, school: { select: { isActive: true, name: true } } } });
  if (!dept) throw AppError.validation("Department not found");
  if (!dept.isActive) throw AppError.validation(`Department ${dept.name} is inactive and cannot be used for new assignments`);
  if (dept.school && !dept.school.isActive) throw AppError.validation(`School ${dept.school.name} is inactive and cannot be used for new assignments`);
}

/** A semester the department has configured. Number-only: students, subjects and exams keep plain numbers for history. */
export async function assertSemesterConfigured(db: Db, departmentId: string, semester: number, allowInactive = false): Promise<void> {
  const row = await db.semester.findUnique({ where: { departmentId_number: { departmentId, number: semester } } });
  if (!row) throw AppError.validation(`Semester ${semester} is not configured for this department`);
  if (!row.isActive && !allowInactive) throw AppError.validation(`${row.name} is inactive and cannot be used for new assignments`);
}

/**
 * Validates a student's department / section / semester against the configured structure and returns the
 * section and program to store. A section must be active, belong to a program of the student's department and
 * be for the student's admission year, so the same label in another program or admission year can never be
 * picked up by mistake. Values unchanged from `previous` may refer to entities deactivated since (or that
 * predate the structure), so editing an unrelated field never fails; anything new must be valid.
 */
export async function resolveAssignment(db: Db, next: AssignmentValues, previous?: PreviousAssignment): Promise<ResolvedAssignment> {
  const sameDept = !!previous && previous.departmentId === next.departmentId;
  if (next.departmentId && !sameDept) await assertDepartmentUsable(db, next.departmentId);

  let sectionId: string | null = null;
  let programId: string | null = null;

  if (next.sectionId) {
    if (!next.departmentId) throw AppError.validation("Choose a department before a section");
    const section = await db.section.findUnique({ where: { id: next.sectionId }, include: { program: true } });
    if (!section) throw AppError.validation("Section not found");
    const unchanged = sameDept && previous?.sectionId === section.id && previous.admissionYear === next.admissionYear;
    if (section.program.departmentId !== next.departmentId) throw AppError.validation(`Section ${section.name} (${section.program.name}) does not belong to the student's department`);
    if (!unchanged) {
      if (section.admissionYear !== next.admissionYear) {
        throw AppError.validation(`Section ${section.name} of ${section.program.name} is for admission year ${section.admissionYear}, but the student's admission year is ${next.admissionYear}`);
      }
      if (!section.isActive || !section.program.isActive) {
        throw AppError.validation(`Section ${section.name} is inactive and cannot be used for new assignments`);
      }
    }
    sectionId = section.id;
    programId = section.programId;
  }

  if (next.semester !== null) {
    const unchanged = sameDept && previous?.semester === next.semester;
    if (!next.departmentId) {
      if (!unchanged) throw AppError.validation("Choose a department before a semester");
    } else if (!unchanged) {
      await assertSemesterConfigured(db, next.departmentId, next.semester);
    }
  }

  return { sectionId, programId, semester: next.semester };
}
