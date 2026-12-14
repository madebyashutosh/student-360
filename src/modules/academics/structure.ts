import { assertUniversalCode, ensureDefaultOffering } from "@/modules/subjects";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit";
import { assertDepartmentUsable, assertSemesterConfigured } from "@/modules/institution";
import { validateBands } from "./calc";
import { listSchemes } from "./facts";
import type { AllocateSubjectsInput, ExaminationInput, GradingSchemeInput, SubjectInput, UpdateSubjectInput } from "./schemas";
import { auditActor, authorizeAcademics, departmentScope } from "./scope";
import { toNumber, type ExaminationView, type GradingSchemeView, type SubjectView } from "./shared";

const conflict = (err: unknown, message: string) => {
  if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict(message);
  throw err;
};

// ---------- subjects ----------

const subjectInclude = { department: { select: { name: true } }, _count: { select: { allocations: true } } } satisfies Prisma.SubjectInclude;

function toSubjectView(s: Prisma.SubjectGetPayload<{ include: typeof subjectInclude }>): SubjectView {
  return {
    id: s.id,
    departmentId: s.departmentId,
    departmentName: s.department.name,
    code: s.code,
    name: s.name,
    credits: toNumber(s.credits),
    semester: s.semester,
    isActive: s.isActive,
    allocations: s._count.allocations,
  };
}

export async function listSubjects(actor: Actor, filter: { departmentId?: string; semester?: number } = {}): Promise<SubjectView[]> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  const scope = departmentScope(actor, "academics:read");
  const rows = await prisma.subject.findMany({
    where: {
      ...(scope ? { departmentId: { in: scope } } : {}),
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.semester ? { semester: filter.semester } : {}),
    },
    include: subjectInclude,
    orderBy: [{ department: { name: "asc" } }, { semester: "asc" }, { code: "asc" }],
    take: 1000,
  });
  return rows.map(toSubjectView);
}

export async function createSubject(actor: Actor, input: SubjectInput): Promise<SubjectView> {
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: input.departmentId });
  try {
    return await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, input.departmentId);
      await assertSemesterConfigured(tx, input.departmentId, input.semester);
      await assertUniversalCode(tx, input.code);
      const subject = await tx.subject.create({
        data: { ...input, createdById: actor.userId, updatedById: actor.userId },
        include: subjectInclude,
      });
      await ensureDefaultOffering(tx, subject, actor.userId);
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "SUBJECT_CREATED",
        targetType: "SUBJECT",
        targetId: subject.id,
        targetLabel: subject.code,
        summary: `Created subject ${subject.code} ${subject.name} (semester ${subject.semester}, ${input.credits} credits)`,
        changes: { code: subject.code, credits: input.credits, semester: subject.semester, departmentId: subject.departmentId },
      });
      return toSubjectView(subject);
    });
  } catch (err) {
    return conflict(err, "A subject with this code already exists in the department");
  }
}

export async function updateSubject(actor: Actor, id: string, input: UpdateSubjectInput): Promise<SubjectView> {
  const existing = await prisma.subject.findUnique({ where: { id } });
  if (!existing) throw AppError.notFound("Subject not found");
  await authorizeAcademics(actor, "EDIT", "academics:write", { departmentId: existing.departmentId });
  try {
    return await prisma.$transaction(async (tx) => {
      if (input.semester !== existing.semester) await assertSemesterConfigured(tx, existing.departmentId, input.semester);
      const used = await tx.subjectResult.count({ where: { subjectId: id } });
      if (used > 0 && (toNumber(existing.credits) !== input.credits || existing.semester !== input.semester)) {
        throw AppError.conflict("Credits and semester cannot change once results exist for this subject");
      }
      const subject = await tx.subject.update({
        where: { id },
        data: { ...input, updatedById: actor.userId },
        include: subjectInclude,
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "SUBJECT_UPDATED",
        targetType: "SUBJECT",
        targetId: id,
        targetLabel: subject.code,
        summary: `Updated subject ${subject.code}`,
        changes: {
          before: { code: existing.code, name: existing.name, credits: toNumber(existing.credits), semester: existing.semester, isActive: existing.isActive },
          after: { code: subject.code, name: subject.name, credits: input.credits, semester: subject.semester, isActive: subject.isActive },
        },
      });
      return toSubjectView(subject);
    });
  } catch (err) {
    return conflict(err, "A subject with this code already exists in the department");
  }
}

// ---------- allocation ----------

/**
 * Allocates subjects to students for a semester. Existing allocations are skipped, never duplicated
 * (unique per student, subject and semester). Returns how many rows were created.
 */
export async function allocateSubjects(actor: Actor, input: AllocateSubjectsInput): Promise<{ created: number; skipped: number }> {
  const subjects = await prisma.subject.findMany({ where: { id: { in: input.subjectIds } }, select: { id: true, code: true, departmentId: true, isActive: true } });
  if (subjects.length !== new Set(input.subjectIds).size) throw AppError.validation("One or more subjects were not found");
  if (subjects.some((s) => !s.isActive)) throw AppError.validation("Inactive subjects cannot be allocated");
  // The department is the section's, not the subject's: a universal subject is allocated wherever it is offered.
  let departmentId = input.departmentId;
  if (input.studentIds?.length) {
    const owners = await prisma.userProfile.findMany({ where: { userId: { in: input.studentIds } }, select: { departmentId: true } });
    const found = new Set(owners.map((o) => o.departmentId));
    if (found.size !== 1 || owners.length !== new Set(input.studentIds).size) throw AppError.validation("Allocate to students of one department at a time");
    departmentId = [...found][0] ?? undefined;
  }
  if (!departmentId) throw AppError.validation("Choose students, or a department, program and admission year");

  await authorizeAcademics(actor, "EDIT", "academics:write", { departmentId });

  await assertSemesterConfigured(prisma, departmentId, input.semester);
  for (const subject of subjects) {
    const offered = await prisma.subjectOffering.count({
      where: { subjectId: subject.id, departmentId, semester: input.semester, status: "ACTIVE", OR: [{ academicYear: null }, { academicYear: input.academicYear }] },
    });
    if (!offered) throw AppError.validation(`${subject.code} is not offered in this department for semester ${input.semester}. Add an offering first`);
  }
  // A section is only valid inside its own program and admission year.
  if (!input.studentIds?.length) {
    const program = await prisma.program.findUnique({ where: { id: input.programId ?? "" }, select: { departmentId: true } });
    if (!program || program.departmentId !== departmentId) throw AppError.validation("The program does not belong to this department");
    if (input.sectionId) {
      const section = await prisma.section.findUnique({ where: { id: input.sectionId }, select: { programId: true, admissionYear: true } });
      if (!section || section.programId !== input.programId || section.admissionYear !== input.admissionYear) {
        throw AppError.validation("The section does not belong to the selected program and admission year");
      }
    }
  }

  const students = await prisma.studentProfile.findMany({
    where: input.studentIds?.length
      ? { userId: { in: input.studentIds }, user: { profile: { departmentId } } }
      : { admissionYear: input.admissionYear, section: { programId: input.programId }, ...(input.sectionId ? { sectionId: input.sectionId } : {}), user: { profile: { departmentId } } },
    select: { userId: true },
    take: 2000,
  });
  if (!students.length) throw AppError.validation("No matching students in the subjects' department");
  if (input.studentIds?.length && students.length !== new Set(input.studentIds).size) {
    throw AppError.validation("Some students are not in the subjects' department");
  }

  const rows = students.flatMap((s) =>
    subjects.map((subject) => ({ studentId: s.userId, subjectId: subject.id, semester: input.semester, academicYear: input.academicYear, createdById: actor.userId })),
  );
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.subjectAllocation.createMany({ data: rows, skipDuplicates: true });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SUBJECTS_ALLOCATED",
      targetType: "SUBJECT",
      targetId: subjects.length === 1 ? subjects[0].id : undefined,
      targetLabel: subjects.map((s) => s.code).join(", "),
      summary: `Allocated ${subjects.map((s) => s.code).join(", ")} to ${students.length} student(s) for semester ${input.semester}`,
      changes: { semester: input.semester, academicYear: input.academicYear, students: students.length, created: count },
    });
    return { created: count, skipped: rows.length - count };
  });
}

export async function removeAllocation(actor: Actor, allocationId: string): Promise<void> {
  const allocation = await prisma.subjectAllocation.findUnique({
    where: { id: allocationId },
    include: { subject: { select: { id: true, code: true, departmentId: true } } },
  });
  if (!allocation) throw AppError.notFound("Allocation not found");
  await authorizeAcademics(actor, "EDIT", "academics:write", { departmentId: allocation.subject.departmentId });
  await prisma.$transaction(async (tx) => {
    if (await tx.subjectResult.count({ where: { studentId: allocation.studentId, subjectId: allocation.subjectId } })) {
      throw AppError.conflict("This subject already has results for the student, so its allocation is kept as history");
    }
    await tx.subjectAllocation.delete({ where: { id: allocationId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SUBJECT_ALLOCATION_REMOVED",
      targetType: "STUDENT",
      targetId: allocation.studentId,
      targetLabel: allocation.subject.code,
      summary: `Removed ${allocation.subject.code} from the semester ${allocation.semester} allocation`,
      changes: { subjectId: allocation.subjectId, semester: allocation.semester },
    });
  });
}

// ---------- grading schemes ----------

export async function listGradingSchemes(actor: Actor): Promise<GradingSchemeView[]> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  return listSchemes();
}

export async function saveGradingScheme(actor: Actor, input: GradingSchemeInput, id?: string): Promise<void> {
  await authorizeAcademics(actor, "MANAGE", "academics:configure", {});
  const problems = validateBands(input.bands);
  if (problems.length) throw AppError.validation(problems[0], problems);
  if (input.bands.some((b) => b.gradePoints > input.maxGradePoint)) {
    throw AppError.validation("Grade points cannot exceed the scheme's maximum grade point");
  }
  try {
    await prisma.$transaction(async (tx) => {
      if (id) {
        const used = await tx.examination.count({ where: { gradingSchemeId: id, results: { some: {} } } });
        const current = await tx.gradeBand.findMany({ where: { schemeId: id } });
        const signature = (bands: { grade: string; minPercent: { toString(): string } | number; gradePoints: { toString(): string } | number; isPass: boolean }[]) =>
          JSON.stringify(bands.map((b) => [b.grade, Number(b.minPercent.toString()), Number(b.gradePoints.toString()), b.isPass]).sort());
        if (used && signature(current) !== signature(input.bands)) {
          throw AppError.conflict("This scheme already graded results. Create a new scheme instead of changing its bands.");
        }
      }
      if (input.isDefault) await tx.gradingScheme.updateMany({ where: { isDefault: true, ...(id ? { id: { not: id } } : {}) }, data: { isDefault: false } });
      const { bands, ...fields } = input;
      const data = { ...fields, updatedById: actor.userId };
      const scheme = id
        ? await tx.gradingScheme.update({ where: { id }, data })
        : await tx.gradingScheme.create({ data: { ...data, createdById: actor.userId } });
      await tx.gradeBand.deleteMany({ where: { schemeId: scheme.id } });
      await tx.gradeBand.createMany({ data: bands.map((b) => ({ ...b, schemeId: scheme.id })) });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "GRADING_SCHEME_SAVED",
        targetType: "GRADING_SCHEME",
        targetId: scheme.id,
        targetLabel: scheme.code,
        summary: `${id ? "Updated" : "Created"} grading scheme ${scheme.name}`,
        changes: { ...fields, bands },
      });
    });
  } catch (err) {
    return conflict(err, "A grading scheme with this code already exists");
  }
}

// ---------- examinations ----------

const examInclude = {
  department: { select: { name: true, schoolId: true } },
  gradingScheme: { select: { name: true } },
  program: { select: { name: true } },
} satisfies Prisma.ExaminationInclude;

async function toExamViews(rows: Prisma.ExaminationGetPayload<{ include: typeof examInclude }>[]): Promise<ExaminationView[]> {
  const counts = await prisma.subjectResult.groupBy({
    by: ["examinationId", "publication"],
    where: { examinationId: { in: rows.map((r) => r.id) } },
    _count: { _all: true },
  });
  const countOf = (examId: string, publication: "DRAFT" | "PUBLISHED") =>
    counts.find((c) => c.examinationId === examId && c.publication === publication)?._count._all ?? 0;
  return rows.map((e) => ({
    id: e.id,
    name: e.name,
    academicYear: e.academicYear,
    semester: e.semester,
    departmentId: e.departmentId,
    departmentName: e.department.name,
    schoolId: e.department.schoolId,
    programId: e.programId,
    programName: e.program.name,
    admissionYear: e.admissionYear,
    gradingSchemeId: e.gradingSchemeId,
    gradingSchemeName: e.gradingScheme.name,
    defaultMaxMarks: toNumber(e.defaultMaxMarks),
    drafts: countOf(e.id, "DRAFT"),
    published: countOf(e.id, "PUBLISHED"),
  }));
}

export async function listExaminations(actor: Actor, filter: { departmentId?: string; programId?: string; admissionYear?: number; semester?: number } = {}): Promise<ExaminationView[]> {
  await authorizeAcademics(actor, "VIEW", "academics:read", {});
  const scope = departmentScope(actor, "academics:read");
  const rows = await prisma.examination.findMany({
    where: {
      ...(scope ? { departmentId: { in: scope } } : {}),
      ...(filter.departmentId ? { departmentId: filter.departmentId } : {}),
      ...(filter.programId || filter.admissionYear ? { ...(filter.programId ? { programId: filter.programId } : {}), ...(filter.admissionYear ? { admissionYear: filter.admissionYear } : {}) } : {}),
      ...(filter.semester ? { semester: filter.semester } : {}),
    },
    include: examInclude,
    orderBy: [{ createdAt: "desc" }],
    take: 200,
  });
  return toExamViews(rows);
}

export async function getExamination(actor: Actor, id: string): Promise<ExaminationView> {
  const row = await prisma.examination.findUnique({ where: { id }, include: examInclude });
  if (!row) throw AppError.notFound("Examination not found");
  await authorizeAcademics(actor, "VIEW", "academics:read", { departmentId: row.departmentId });
  const [view] = await toExamViews([row]);
  return view;
}

export async function createExamination(actor: Actor, input: ExaminationInput): Promise<ExaminationView> {
  await authorizeAcademics(actor, "CREATE", "academics:write", { departmentId: input.departmentId });
  const scheme = input.gradingSchemeId
    ? await prisma.gradingScheme.findUnique({ where: { id: input.gradingSchemeId } })
    : await prisma.gradingScheme.findFirst({ where: { isDefault: true } });
  if (!scheme) throw AppError.validation("No grading scheme is available. An administrator must configure a default grading scheme first.");
  try {
    return await prisma.$transaction(async (tx) => {
      await assertDepartmentUsable(tx, input.departmentId);
      await assertSemesterConfigured(tx, input.departmentId, input.semester);
      const program = await tx.program.findUnique({ where: { id: input.programId } });
      if (!program || program.departmentId !== input.departmentId) throw AppError.validation("The program does not belong to this department");
      if (!program.isActive) throw AppError.validation("The program is archived; it cannot be used for new examinations");
      const sections = await tx.section.count({ where: { programId: program.id, admissionYear: input.admissionYear, isActive: true } });
      if (!sections) throw AppError.validation("No active section exists for this program and admission year. Create a section under Administration → Institutional Structure first");
      const exam = await tx.examination.create({
        data: {
          name: input.name,
          academicYear: input.academicYear,
          semester: input.semester,
          departmentId: input.departmentId,
          programId: program.id,
          admissionYear: input.admissionYear,
          gradingSchemeId: scheme.id,
          defaultMaxMarks: input.defaultMaxMarks,
          createdById: actor.userId,
        },
        include: examInclude,
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "EXAMINATION_CREATED",
        targetType: "EXAMINATION",
        targetId: exam.id,
        targetLabel: `${exam.name} · Sem ${exam.semester} · ${exam.admissionYear}`,
        summary: `Created examination ${exam.name} (semester ${exam.semester}, admission year ${exam.admissionYear}, ${exam.academicYear})`,
        changes: { departmentId: exam.departmentId, programId: exam.programId, admissionYear: exam.admissionYear, semester: exam.semester, gradingScheme: scheme.code },
      });
      const [view] = await toExamViews([exam]);
      return view;
    });
  } catch (err) {
    return conflict(err, "This examination already exists for the program, admission year, semester and year");
  }
}
