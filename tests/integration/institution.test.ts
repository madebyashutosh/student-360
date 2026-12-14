import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  createDepartment,
  createProgram,
  createSchool,
  createSection,
  createSemesters,
  deleteStructure,
  getStructureTree,
  listDepartments,
  listQuerySchema,
  listSchools,
  listSections,
  listSemesters,
  setStructureActive,
  updateSchool,
  updateSection,
} from "@/modules/institution";
import { createStudent, createStudentSchema, getStudentProfile, reassignSection, updateStudent, updateStudentSchema } from "@/modules/students";

// Runs against the local database; every row carries a run tag and is removed afterwards.
const configured = !!process.env.DATABASE_URL;
const tag = `in-${randomUUID().slice(0, 8)}`.toUpperCase();
const email = (n: string) => `${tag.toLowerCase()}.${n}@example.edu`;
const q = (over: Record<string, unknown> = {}) => listQuerySchema.parse(over);

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE" } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

const studentInput = (n: string, over: Record<string, unknown> = {}) =>
  createStudentSchema.parse({
    name: `Student ${n}`,
    email: email(n),
    admissionNumber: `${tag}-A${n}`,
    institutionalId: `${tag}-I${n}`,
    admissionYear: 2026,
    accountStatus: "PENDING_ACTIVATION",
    ...over,
  });

describe.skipIf(!configured)("institutional structure (database)", () => {
  let admin: Actor;
  let faculty: Actor;
  let schoolId: string;
  let deptId: string;
  let programId: string;
  let otherProgramId: string;
  let secA25: string;
  let secB25: string;
  let secA26: string;
  let otherProgramSec: string;

  beforeAll(async () => {
    await ensureRegistry();
    admin = await makeActor("admin", "ADMINISTRATOR");
    faculty = await makeActor("faculty", "FACULTY");
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag.toLowerCase()}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag.toLowerCase()}.` } }, { targetLabel: { startsWith: tag } }] } });
    await prisma.studentAcademicMapping.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.section.deleteMany({ where: { program: { department: { code: { startsWith: tag } } } } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
    await prisma.school.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("creates a school, department, program, sections and semesters without code changes", async () => {
    const school = await createSchool(admin, { code: `${tag}-S`, name: `${tag} School`, description: null });
    schoolId = school.id;
    deptId = (await createDepartment(admin, { schoolId, code: `${tag}-D`, name: `${tag} Dept`, description: null })).id;
    programId = (await createProgram(admin, { departmentId: deptId, code: `${tag}-P`, name: `${tag} Program`, description: null })).id;
    otherProgramId = (await createProgram(admin, { departmentId: deptId, code: `${tag}-Q`, name: `${tag} Other`, description: null })).id;
    secA25 = (await createSection(admin, { programId, name: "A", admissionYear: 2026, expectedGraduationYear: 2030 })).id;
    secB25 = (await createSection(admin, { programId, name: "B", admissionYear: 2026, expectedGraduationYear: null })).id;
    expect(await createSemesters(admin, { departmentId: deptId, count: 4 })).toHaveLength(4);
  });

  it("allows the same section label across admission years and programs, as separate sections", async () => {
    secA26 = (await createSection(admin, { programId, name: "A", admissionYear: 2027, expectedGraduationYear: 2031 })).id;
    otherProgramSec = (await createSection(admin, { programId: otherProgramId, name: "A", admissionYear: 2026, expectedGraduationYear: null })).id;
    expect(new Set([secA25, secA26, otherProgramSec]).size).toBe(3);

    const rows = await prisma.section.findMany({ where: { id: { in: [secA25, secA26, otherProgramSec] } } });
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(secA25)?.admissionYear).toBe(2026);
    expect(byId.get(secA26)?.admissionYear).toBe(2027);
    expect(byId.get(secA25)?.programId).toBe(byId.get(secA26)?.programId);
    expect(byId.get(otherProgramSec)?.programId).toBe(otherProgramId);
    expect(byId.get(secA25)?.expectedGraduationYear).toBe(2030);
  });

  it("surfaces new entities in the dropdown tree and filtered lists", async () => {
    const tree = await getStructureTree(admin);
    expect(tree.departments.find((d) => d.id === deptId)?.schoolId).toBe(schoolId);
    expect(tree.programs.filter((p) => p.departmentId === deptId)).toHaveLength(2);
    expect(tree.sections.filter((x) => x.departmentId === deptId)).toHaveLength(4);
    expect(tree.semesters.filter((m) => m.departmentId === deptId).map((m) => m.number)).toEqual([1, 2, 3, 4]);

    expect((await listDepartments(admin, q({ schoolId }))).items.map((d) => d.id)).toEqual([deptId]);
    const sections = await listSections(admin, q({ programId }));
    expect(sections.items.map((x) => `${x.name}${x.admissionYear}`).sort()).toEqual(["A2026", "A2027", "B2026"]);
    expect((await listSections(admin, q({ programId, year: 2027 }))).items.map((x) => x.id)).toEqual([secA26]);
    expect((await listSemesters(admin, q({ departmentId: deptId, size: 2 }))).pageCount).toBe(2);
    expect((await listSchools(admin, q({ q: tag }))).total).toBe(1);
  });

  it("prevents duplicates and invalid parents", async () => {
    await expect(createSchool(admin, { code: `${tag}-S`, name: "Dup", description: null })).rejects.toMatchObject({ status: 409 });
    await expect(createSection(admin, { programId, name: "a", admissionYear: 2026, expectedGraduationYear: null })).rejects.toMatchObject({ status: 409 });
    await expect(createSection(admin, { programId: randomUUID(), name: "Z", admissionYear: 2026, expectedGraduationYear: null })).rejects.toMatchObject({ status: 400 });
    await expect(createSemesters(admin, { departmentId: deptId, number: 2 })).rejects.toMatchObject({ status: 409 });
    await expect(createDepartment(admin, { schoolId: randomUUID(), code: `${tag}-X`, name: "X", description: null })).rejects.toMatchObject({ status: 400 });
  });

  it("denies structure changes to non-administrators", async () => {
    await expect(createSchool(faculty, { code: `${tag}-F`, name: "No", description: null })).rejects.toMatchObject({ status: 403 });
    await expect(createSection(faculty, { programId, name: "Z", admissionYear: 2026, expectedGraduationYear: null })).rejects.toMatchObject({ status: 403 });
    await expect(setStructureActive(faculty, "sections", secA25, false)).rejects.toMatchObject({ status: 403 });
    await expect(deleteStructure(faculty, "sections", secA25)).rejects.toMatchObject({ status: 403 });
    await expect(listSchools(faculty, q())).rejects.toMatchObject({ status: 403 });
  });

  it("assigns students to a section of the right program and admission year", async () => {
    await expect(createStudent(admin, studentInput("bad1", { departmentId: deptId, sectionId: randomUUID() }))).rejects.toMatchObject({ status: 400 });
    await expect(createStudent(admin, studentInput("bad2", { departmentId: deptId, sectionId: secA25, semester: 9 }))).rejects.toMatchObject({ status: 400 });
    // The section is for admission year 2026; the student was admitted in 2025.
    await expect(createStudent(admin, studentInput("bad3", { admissionYear: 2025, departmentId: deptId, sectionId: secA25 }))).rejects.toMatchObject({ status: 400 });
    // A section of another program than the one selected.
    await expect(createStudent(admin, studentInput("bad4", { admissionYear: 2026, departmentId: deptId, programId, sectionId: otherProgramSec }))).rejects.toMatchObject({ status: 400 });

    const { id } = await createStudent(admin, studentInput("s1", { admissionYear: 2026, departmentId: deptId, programId, sectionId: secA25, semester: 2 }));
    const row = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: id }, include: { section: true } });
    expect(row.sectionId).toBe(secA25);
    expect(row.section?.programId).toBe(programId);
    expect(row.section?.name).toBe("A");
    expect(row.admissionYear).toBe(2026);
    expect((await getStudentProfile(admin, id)).section).toBe("A");
  });

  it("moves students between sections of their admission year and rejects other years or programs", async () => {
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { sectionId: secA25 } });
    expect(await reassignSection(admin, { studentIds: [s.userId], sectionId: secB25 })).toEqual({ moved: 1 });
    expect((await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s.userId }, include: { section: true } })).section?.name).toBe("B");
    expect(await reassignSection(admin, { studentIds: [s.userId], sectionId: secB25 })).toEqual({ moved: 0 });
    // Same label, different admission year / different program.
    await expect(reassignSection(admin, { studentIds: [s.userId], sectionId: secA26 })).rejects.toMatchObject({ status: 400 });
    await expect(reassignSection(admin, { studentIds: [s.userId], sectionId: otherProgramSec })).rejects.toMatchObject({ status: 400 });
  });

  it("carries a section rename to current records", async () => {
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { admissionYear: 2026, sectionId: { not: null }, user: { email: email("s1") } } });
    await updateSection(admin, s.sectionId as string, { name: "Q2", expectedGraduationYear: 2030 });
    expect((await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s.userId }, include: { section: true } })).section?.name).toBe("Q2");
    await updateSchool(admin, schoolId, { code: `${tag}-S`, name: `${tag} School 2`, description: "x" });
  });

  it("guards archiving and blocks deletion of records in use", async () => {
    await expect(setStructureActive(admin, "schools", schoolId, false)).rejects.toMatchObject({ status: 409 });
    await expect(setStructureActive(admin, "departments", deptId, false)).rejects.toMatchObject({ status: 409 });
    await expect(setStructureActive(admin, "programs", programId, false)).rejects.toMatchObject({ status: 409 });
    const used = await prisma.studentProfile.findFirstOrThrow({ where: { user: { email: email("s1") } } });
    await expect(deleteStructure(admin, "sections", used.sectionId as string)).rejects.toMatchObject({ status: 409 });
    await expect(deleteStructure(admin, "programs", programId)).rejects.toMatchObject({ status: 409 });
    const sem2 = await prisma.semester.findFirstOrThrow({ where: { departmentId: deptId, number: 2 } });
    await expect(deleteStructure(admin, "semesters", sem2.id)).rejects.toMatchObject({ status: 409 });
  });

  it("keeps archived sections on existing students but rejects them for new assignments", async () => {
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { user: { email: email("s1") } } });
    await setStructureActive(admin, "sections", secA25, false);
    await expect(createStudent(admin, studentInput("s2", { admissionYear: 2026, departmentId: deptId, programId, sectionId: secA25 }))).rejects.toMatchObject({ status: 400 });
    await expect(reassignSection(admin, { studentIds: [s.userId], sectionId: secA25 })).rejects.toMatchObject({ status: 400 });
    expect((await getStructureTree(faculty)).sections.some((x) => x.id === secA25)).toBe(false);

    // Unrelated edits to an existing student still work.
    await updateStudent(admin, s.userId, updateStudentSchema.parse({
      name: "Renamed Student",
      email: email("s1"),
      admissionNumber: `${tag}-As1`,
      institutionalId: `${tag}-Is1`,
      admissionYear: 2026,
      departmentId: deptId,
      programId,
      sectionId: s.sectionId,
      semester: 2,
    }));
    expect((await getStudentProfile(admin, s.userId)).name).toBe("Renamed Student");
  });
});
