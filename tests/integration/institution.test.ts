import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  createBatch,
  createDepartment,
  createDivision,
  createSchool,
  createSemesters,
  deleteStructure,
  getStructureTree,
  listBatches,
  listDepartments,
  listDivisions,
  listQuerySchema,
  listSchools,
  listSemesters,
  setStructureActive,
  updateBatch,
  updateDivision,
  updateSchool,
} from "@/modules/institution";
import { createStudent, createStudentSchema, getStudentProfile, reassignDivision, updateStudent, updateStudentSchema } from "@/modules/students";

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
  let batchId: string;
  let divA: string;
  let divB: string;
  const batchName = `${tag}-B`;

  beforeAll(async () => {
    await ensureRegistry();
    admin = await makeActor("admin", "ADMINISTRATOR");
    faculty = await makeActor("faculty", "FACULTY");
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag.toLowerCase()}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag.toLowerCase()}.` } }, { targetLabel: { startsWith: tag } }] } });
    await prisma.studentAcademicMapping.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.division.deleteMany({ where: { batch: { department: { code: { startsWith: tag } } } } });
    await prisma.batch.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
    await prisma.school.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("creates a school, department, batch, divisions and semesters without code changes", async () => {
    const school = await createSchool(admin, { code: `${tag}-S`, name: `${tag} School`, description: null });
    schoolId = school.id;
    const dept = await createDepartment(admin, { schoolId, code: `${tag}-D`, name: `${tag} Dept`, description: null });
    deptId = dept.id;
    const batch = await createBatch(admin, { departmentId: deptId, name: batchName, admissionYear: 2030, startYear: 2030, expectedEndYear: 2034, status: "ACTIVE" });
    batchId = batch.id;
    divA = (await createDivision(admin, { batchId, name: "P" })).id;
    divB = (await createDivision(admin, { batchId, name: "Q" })).id;
    const sems = await createSemesters(admin, { departmentId: deptId, count: 4 });
    expect(sems).toHaveLength(4);
  });

  it("surfaces new entities in the dropdown tree and filtered lists", async () => {
    const tree = await getStructureTree(admin);
    expect(tree.schools.some((s) => s.id === schoolId)).toBe(true);
    expect(tree.departments.find((d) => d.id === deptId)?.schoolId).toBe(schoolId);
    expect(tree.batches.filter((b) => b.departmentId === deptId)).toHaveLength(1);
    expect(tree.semesters.filter((s) => s.departmentId === deptId).map((s) => s.number)).toEqual([1, 2, 3, 4]);

    expect((await listDepartments(admin, q({ schoolId }))).items.map((d) => d.id)).toEqual([deptId]);
    expect((await listBatches(admin, q({ departmentId: deptId }))).items).toHaveLength(1);
    expect((await listDivisions(admin, q({ batchId }))).items.map((d) => d.name).sort()).toEqual(["P", "Q"]);
    expect((await listSemesters(admin, q({ departmentId: deptId, size: 2 }))).pageCount).toBe(2);
    expect((await listSchools(admin, q({ q: tag }))).total).toBe(1);
  });

  it("prevents duplicates and invalid parents", async () => {
    await expect(createSchool(admin, { code: `${tag}-S`, name: "Dup", description: null })).rejects.toMatchObject({ status: 409 });
    await expect(createDivision(admin, { batchId, name: "P" })).rejects.toMatchObject({ status: 409 });
    await expect(createBatch(admin, { departmentId: deptId, name: batchName, admissionYear: 2030, startYear: null, expectedEndYear: null, status: "ACTIVE" })).rejects.toMatchObject({ status: 409 });
    await expect(createSemesters(admin, { departmentId: deptId, number: 2 })).rejects.toMatchObject({ status: 409 });
    await expect(createDepartment(admin, { schoolId: randomUUID(), code: `${tag}-X`, name: "X", description: null })).rejects.toMatchObject({ status: 400 });
  });

  it("denies structure changes to non-administrators", async () => {
    await expect(createSchool(faculty, { code: `${tag}-F`, name: "No", description: null })).rejects.toMatchObject({ status: 403 });
    await expect(setStructureActive(faculty, "schools", schoolId, false)).rejects.toMatchObject({ status: 403 });
    await expect(deleteStructure(faculty, "schools", schoolId)).rejects.toMatchObject({ status: 403 });
    await expect(listSchools(faculty, q())).rejects.toMatchObject({ status: 403 });
  });

  it("validates student mapping against the configured structure", async () => {
    await expect(createStudent(admin, studentInput("bad1", { departmentId: deptId, batch: "9999" }))).rejects.toMatchObject({ status: 400 });
    await expect(createStudent(admin, studentInput("bad2", { departmentId: deptId, batch: batchName, semester: 9 }))).rejects.toMatchObject({ status: 400 });
    await expect(createStudent(admin, studentInput("bad3", { departmentId: deptId, division: "P" }))).rejects.toMatchObject({ status: 400 });

    const { id } = await createStudent(admin, studentInput("s1", { departmentId: deptId, batch: batchName.toLowerCase(), division: "p", semester: 2 }));
    const row = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: id } });
    expect(row.batchId).toBe(batchId);
    expect(row.divisionId).toBe(divA);
    expect(row.batch).toBe(batchName);
    expect(row.division).toBe("P");
    expect((await getStudentProfile(admin, id)).batch).toBe(batchName);
  });

  it("moves students between divisions of their batch and rejects other batches", async () => {
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { batchId } });
    expect(await reassignDivision(admin, { studentIds: [s.userId], divisionId: divB })).toEqual({ moved: 1 });
    expect((await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s.userId } })).division).toBe("Q");
    expect(await reassignDivision(admin, { studentIds: [s.userId], divisionId: divB })).toEqual({ moved: 0 });

    const other = await createBatch(admin, { departmentId: deptId, name: `${tag}-OTHER`, admissionYear: 2031, startYear: null, expectedEndYear: null, status: "ACTIVE" });
    const otherDiv = await createDivision(admin, { batchId: other.id, name: "Z" });
    await expect(reassignDivision(admin, { studentIds: [s.userId], divisionId: otherDiv.id })).rejects.toMatchObject({ status: 400 });
    await deleteStructure(admin, "divisions", otherDiv.id);
    expect(await prisma.division.findUnique({ where: { id: otherDiv.id } })).toBeNull();
  });

  it("carries a batch rename to current mappings", async () => {
    const renamed = `${batchName}R`;
    await updateBatch(admin, batchId, { name: renamed, admissionYear: 2030, startYear: 2030, expectedEndYear: 2034, status: "ACTIVE" });
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { batchId } });
    expect(s.batch).toBe(renamed);
    await updateDivision(admin, divB, { name: "Q2" });
    expect((await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s.userId } })).division).toBe("Q2");
    await updateSchool(admin, schoolId, { code: `${tag}-S`, name: `${tag} School 2`, description: "x" });
  });

  it("guards deactivation and blocks deletion of records in use", async () => {
    await expect(setStructureActive(admin, "schools", schoolId, false)).rejects.toMatchObject({ status: 409 });
    await expect(setStructureActive(admin, "departments", deptId, false)).rejects.toMatchObject({ status: 409 });
    await expect(deleteStructure(admin, "divisions", divB)).rejects.toMatchObject({ status: 409 });
    await expect(deleteStructure(admin, "batches", batchId)).rejects.toMatchObject({ status: 409 });
    const sem2 = await prisma.semester.findFirstOrThrow({ where: { departmentId: deptId, number: 2 } });
    await expect(deleteStructure(admin, "semesters", sem2.id)).rejects.toMatchObject({ status: 409 });
  });

  it("keeps deactivated entities on existing students but rejects them for new assignments", async () => {
    const s = await prisma.studentProfile.findFirstOrThrow({ where: { batchId } });
    const batch = await prisma.batch.findUniqueOrThrow({ where: { id: batchId } });
    await setStructureActive(admin, "divisions", divA, false);
    await expect(createStudent(admin, studentInput("s2", { departmentId: deptId, batch: batch.name, division: "P" }))).rejects.toMatchObject({ status: 400 });
    await expect(reassignDivision(admin, { studentIds: [s.userId], divisionId: divA })).rejects.toMatchObject({ status: 400 });

    const tree = await getStructureTree(faculty);
    expect(tree.divisions.some((d) => d.id === divA)).toBe(false);

    // Unrelated edits to an existing student still work and history stays readable.
    await updateStudent(admin, s.userId, updateStudentSchema.parse({
      name: "Renamed Student",
      email: email("s1"),
      admissionNumber: `${tag}-As1`,
      institutionalId: `${tag}-Is1`,
      admissionYear: 2026,
      departmentId: deptId,
      batch: batch.name,
      division: "Q2",
      semester: 2,
    }));
    expect((await getStudentProfile(admin, s.userId)).name).toBe("Renamed Student");

    await setStructureActive(admin, "divisions", divB, false);
    await setStructureActive(admin, "batches", batchId, false);
    await expect(setStructureActive(admin, "divisions", divB, true)).rejects.toMatchObject({ status: 409 });
    await expect(createDivision(admin, { batchId, name: "R" })).rejects.toMatchObject({ status: 400 });
  });
});
