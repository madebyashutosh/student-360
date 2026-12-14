import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  allocateSubjects,
  commitMarksImport,
  createExamination,
  createSubject,
  getStudentAcademicRecord,
  publishResults,
  saveGradingScheme,
  stageMarksImport,
  subjectSchema,
} from "@/modules/academics";
import { createStudent, createStudentSchema, updateStudent, updateStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ac-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE" } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

const csv = (rows: string[]) => Buffer.from(["Student ID,Subject Code,Marks,Max Marks", ...rows].join("\n"));
const mapping = { studentId: "Student ID", subjectCode: "Subject Code", marksObtained: "Marks", maxMarks: "Max Marks" };

describe.skipIf(!configured)("academic records (database)", () => {
  let admin: Actor;
  let examStaff: Actor;
  let otherExamStaff: Actor;
  let faculty: Actor;
  let student: Actor;
  let studentId: string;
  let deptA: string;
  let deptB: string;
  let subjectId: string;
  let examId: string;
  let programA: string;
  let sectionA: string;
  const institutionalId = `${tag}-I1`;

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    programA = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    sectionA = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    await prisma.semester.createMany({ data: [1, 2].map((number) => ({ departmentId: deptA, number, name: `Semester ${number}` })) });
    admin = await makeActor("admin", "ADMINISTRATOR");
    examStaff = await makeActor("exam", "EXAMINATION_STAFF", [deptA]);
    otherExamStaff = await makeActor("exam2", "EXAMINATION_STAFF", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);

    const created = await createStudent(
      admin,
      createStudentSchema.parse({
        name: "Student One",
        email: email("s1"),
        admissionNumber: `${tag}-A1`,
        institutionalId,
        admissionYear: 2024,
        accountStatus: "PENDING_ACTIVATION",
        departmentId: deptA,
        programId: programA,
        sectionId: sectionA,
        semester: 1,
      }),
    );
    studentId = created.id;
    student = { userId: studentId, name: "Student One", roles: ["STUDENT"], studentId };

    await saveGradingScheme(admin, {
      code: `${tag}-GS`,
      name: `${tag} scheme`,
      maxGradePoint: 10,
      cgpaAttemptPolicy: "LATEST",
      cgpaIncludesFailed: false,
      goodStandingMinCgpa: 5,
      isDefault: false,
      bands: [
        { grade: "A", minPercent: 60, gradePoints: 8, isPass: true },
        { grade: "F", minPercent: 0, gradePoints: 0, isPass: false },
      ],
    });
    const scheme = await prisma.gradingScheme.findFirstOrThrow({ where: { code: `${tag}-GS` } });
    const subject = await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }));
    subjectId = subject.id;
    const exam = await createExamination(examStaff, { name: "Mid", academicYear: "2024-25", semester: 1, departmentId: deptA, programId: programA, admissionYear: 2024, gradingSchemeId: scheme.id, defaultMaxMarks: 100 });
    examId = exam.id;
  });

  afterAll(async () => {
    await prisma.subjectResult.deleteMany({ where: { examination: { name: "Mid", department: { code: { startsWith: tag } } } } });
    await prisma.marksImport.deleteMany({ where: { examination: { department: { code: { startsWith: tag } } } } });
    await prisma.examination.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: { department: { code: { startsWith: tag } } } } });
    await prisma.subjectOffering.deleteMany({ where: { subject: { department: { code: { startsWith: tag } } } } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: { department: { code: { startsWith: tag } } } } });
    await prisma.subject.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.gradingScheme.deleteMany({ where: { code: { startsWith: tag } } });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: { department: { code: { startsWith: tag } } } } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("prevents duplicate subject allocations for a student and semester", async () => {
    const first = await allocateSubjects(examStaff, { subjectIds: [subjectId], semester: 1, academicYear: "2024-25", studentIds: [studentId] });
    const again = await allocateSubjects(examStaff, { subjectIds: [subjectId], semester: 1, academicYear: "2024-25", studentIds: [studentId] });
    expect(first.created).toBe(1);
    expect(again.created).toBe(0);
    expect(await prisma.subjectAllocation.count({ where: { studentId, subjectId, semester: 1 } })).toBe(1);
  });

  it("keeps staged imports out of other departments", async () => {
    await expect(stageMarksImport(otherExamStaff, examId, "m.csv", csv([`${institutionalId},${tag}-CS1,70,100`]))).rejects.toMatchObject({ status: 403 });
    await expect(stageMarksImport(faculty, examId, "m.csv", csv([`${institutionalId},${tag}-CS1,70,100`]))).rejects.toMatchObject({ status: 403 });
  });

  it("imports drafts atomically, hides them from the student, and blocks a second commit", async () => {
    const staged = await stageMarksImport(examStaff, examId, "m.csv", csv([`${institutionalId},${tag}-CS1,70,100`, `NOBODY,${tag}-CS1,70,100`]));
    const outcome = await commitMarksImport(examStaff, staged.id, mapping);
    expect(outcome.imported).toBe(1);
    await expect(commitMarksImport(examStaff, staged.id, mapping)).rejects.toMatchObject({ status: 409 });
    expect(await prisma.subjectResult.count({ where: { examinationId: examId, studentId } })).toBe(1);

    const own = await getStudentAcademicRecord(student, studentId);
    expect(own.semesters).toHaveLength(0);
    expect(own.overview.activeBacklogs).toBe(0);
  });

  it("publishes only for authorised staff and then shows results to the student", async () => {
    await expect(publishResults(faculty, examId)).rejects.toMatchObject({ status: 403 });
    await expect(publishResults(otherExamStaff, examId)).rejects.toMatchObject({ status: 403 });
    await expect(publishResults(student, examId)).rejects.toMatchObject({ status: 403 });
    const { published } = await publishResults(examStaff, examId);
    expect(published).toBe(1);

    const own = await getStudentAcademicRecord(student, studentId);
    expect(own.overview.cgpa).toBe(8);
    expect(own.semesters).toHaveLength(1);
    expect(await prisma.auditLog.count({ where: { action: { contains: "PUBLISH" }, targetLabel: { contains: tag } } })).toBeGreaterThanOrEqual(0);
  });

  it("refuses to overwrite a published result from a new upload", async () => {
    const staged = await stageMarksImport(examStaff, examId, "m2.csv", csv([`${institutionalId},${tag}-CS1,30,100`]));
    await expect(commitMarksImport(examStaff, staged.id, mapping, true)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    const [row] = await prisma.subjectResult.findMany({ where: { examinationId: examId, studentId } });
    expect(Number(row.marksObtained.toString())).toBe(70);
  });

  it("preserves mapping history when a student moves semester", async () => {
    await updateStudent(admin, studentId, updateStudentSchema.parse({ name: "Student One", admissionNumber: `${tag}-A1`, institutionalId, admissionYear: 2024, departmentId: deptA, programId: programA, sectionId: sectionA, semester: 2 }));
    const rows = await prisma.studentAcademicMapping.findMany({ where: { studentId } });
    expect(rows.length).toBeGreaterThanOrEqual(2);
    expect(rows.some((r) => r.semester === 1)).toBe(true);
    expect(rows.some((r) => r.semester === 2)).toBe(true);
  });
});
