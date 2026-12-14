import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty, createSession, getSessionDetail } from "@/modules/attendance";
import { createProgram, createSection, createDepartment, createSchool, createSemesters, getStructureTree } from "@/modules/institution";
import { getStructureReferences } from "@/modules/references";
import { createStudent, createStudentSchema } from "@/modules/students";

// Section A of two admission years in one program shares a label but must never share students, attendance or allocations.
const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `sc-${randomUUID().slice(0, 8)}`.toUpperCase();
const mail = (n: string) => `${tag.toLowerCase()}.${n}@example.edu`;
const YEAR = "2026-27";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: mail(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] ?? null } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

describe.skipIf(!configured)("sections with identical labels across admission years (database)", () => {
  let admin: Actor;
  let faculty: Actor;
  let deptId: string;
  let programId: string;
  let sec25: string;
  let sec26: string;
  let subjectId: string;
  const students: Record<"y25" | "y26", string> = { y25: "", y26: "" };

  const student = async (key: "y25" | "y26", admissionYear: number, sectionId: string) => {
    const { id } = await createStudent(
      admin,
      createStudentSchema.parse({
        name: `Student ${key}`,
        email: mail(key),
        admissionNumber: `${tag}-A-${key}`,
        institutionalId: `${tag}-I-${key}`,
        admissionYear,
        accountStatus: "PENDING_ACTIVATION",
        departmentId: deptId,
        programId,
        sectionId,
        semester: 1,
      }),
    );
    students[key] = id;
  };

  beforeAll(async () => {
    await ensureRegistry();
    admin = await makeActor("admin", "ADMINISTRATOR");
    const school = await createSchool(admin, { code: `${tag}-S`, name: `${tag} School`, description: null });
    deptId = (await createDepartment(admin, { schoolId: school.id, code: `${tag}-D`, name: `${tag} Dept`, description: null })).id;
    faculty = await makeActor("faculty", "FACULTY", [deptId]);
    programId = (await createProgram(admin, { departmentId: deptId, code: `${tag}-P`, name: `${tag} Program`, description: null })).id;
    await createSemesters(admin, { departmentId: deptId, count: 2 });
    sec25 = (await createSection(admin, { programId, name: "A", admissionYear: 2025, expectedGraduationYear: 2029 })).id;
    sec26 = (await createSection(admin, { programId, name: "A", admissionYear: 2026, expectedGraduationYear: 2030 })).id;
    await student("y25", 2025, sec25);
    await student("y26", 2026, sec26);
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptId, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.attendanceRecord.deleteMany({ where: { session: { subject: dept } } });
    await prisma.attendanceSession.deleteMany({ where: { subject: dept } });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId: { in: Object.values(students) } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag.toLowerCase()}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag.toLowerCase()}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
    await prisma.school.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("keeps the two sections apart while both read 'Section A'", async () => {
    expect(sec25).not.toBe(sec26);
    const tree = await getStructureTree(admin);
    const mine = tree.sections.filter((s) => s.programId === programId);
    expect(mine.map((s) => s.name)).toEqual(["A", "A"]);
    expect(mine.map((s) => s.admissionYear).sort()).toEqual([2025, 2026]);
  });

  it("records the section for each student and their mapping", async () => {
    const rows = await prisma.studentProfile.findMany({ where: { userId: { in: Object.values(students) } }, include: { section: true } });
    const byYear = new Map(rows.map((r) => [r.admissionYear, r]));
    expect(byYear.get(2025)?.sectionId).toBe(sec25);
    expect(byYear.get(2026)?.sectionId).toBe(sec26);
    expect(byYear.get(2026)?.section?.programId).toBe(programId);
    const mapping = await prisma.studentAcademicMapping.findFirstOrThrow({ where: { studentId: students.y26, effectiveTo: null } });
    expect(mapping.sectionId).toBe(sec26);
  });

  it("rejects placing a student in a section of another admission year", async () => {
    await expect(
      createStudent(admin, createStudentSchema.parse({
        name: "Wrong", email: mail("wrong"), admissionNumber: `${tag}-A-w`, institutionalId: `${tag}-I-w`, admissionYear: 2025,
        accountStatus: "PENDING_ACTIVATION", departmentId: deptId, programId, sectionId: sec26,
      })),
    ).rejects.toMatchObject({ status: 400 });
  });

  it("allocates a subject to Section A of 2026 without touching Section A of 2025", async () => {
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, departmentId: deptId, programId, admissionYear: 2026, sectionId: sec26 });
    const allocated = await prisma.subjectAllocation.findMany({ where: { subjectId } });
    expect(allocated.map((a) => a.studentId)).toEqual([students.y26]);
  });

  it("builds the attendance roster only from the session's own section", async () => {
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: sec26, academicYear: YEAR });
    const session = await createSession(admin, { subjectId, sectionId: sec26, semester: 1, academicYear: YEAR, date: "2026-08-03", slot: 1 });
    const { roster } = await getSessionDetail(admin, session.id);
    expect(roster.map((r) => r.studentId)).toEqual([students.y26]);

    // Allocating the 2025 section does not leak it into the 2026 roster either.
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, departmentId: deptId, programId, admissionYear: 2025, sectionId: sec25 });
    expect((await getSessionDetail(admin, session.id)).roster.map((r) => r.studentId)).toEqual([students.y26]);
    const other = await createSession(admin, { subjectId, sectionId: sec25, semester: 1, academicYear: YEAR, date: "2026-08-04", slot: 1 });
    expect((await getSessionDetail(admin, other.id)).roster.map((r) => r.studentId)).toEqual([students.y25]);
  });

  it("lists each section's students and offerings under its own references", async () => {
    const refs = await getStructureReferences(admin, "sections", sec25);
    const text = JSON.stringify(refs);
    expect(text).toContain("Section A");
    expect(text).toContain(`year=2025`);
    expect(text).not.toContain(`year=2026`);
  });

  it("denies faculty access to section references", async () => {
    const outsider = await makeActor("outsider", "FACULTY", [deptId]);
    await expect(getStructureReferences(outsider, "sections", sec25)).rejects.toMatchObject({ status: 403 });
  });
});
