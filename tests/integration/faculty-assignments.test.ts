import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule, ensureRegistry } from "@/modules/access";
import { createSubject, subjectSchema } from "@/modules/academics";
import { listEligibleFaculty } from "@/modules/academic-operations";
import {
  assignFaculty, createSession, getAssignmentOptions, listAssignments, listFaculty, listManagedAssignments, removeAssignment,
} from "@/modules/attendance";

const configured = !!process.env.DATABASE_URL;
const tag = `FA${randomUUID().slice(0, 6).toUpperCase()}`;
const YEAR = "2031-32";

async function makeActor(name: string, role: Actor["roles"][number], departmentId: string): Promise<Actor> {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag.toLowerCase()}.${name}@example.edu`, emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds: [departmentId] };
}

describe.skipIf(!configured)("faculty assignments in Subject Management", () => {
  let admin: Actor, coordA: Actor, facA1: Actor, facA2: Actor, facB: Actor;
  let deptA: string, deptB: string, programA: string, secA1: string, secA2: string, secB: string, subjA: string, subjB: string;

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    programA = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-PA`, name: `${tag} Program A` } })).id;
    const programB = (await prisma.program.create({ data: { departmentId: deptB, code: `${tag}-PB`, name: `${tag} Program B` } })).id;
    secA1 = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    secA2 = (await prisma.section.create({ data: { programId: programA, name: "B", admissionYear: 2024 } })).id;
    secB = (await prisma.section.create({ data: { programId: programB, name: "A", admissionYear: 2024 } })).id;
    for (const departmentId of [deptA, deptB]) await prisma.semester.create({ data: { departmentId, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR", deptA);
    coordA = await makeActor("coord", "ACADEMIC_COORDINATOR", deptA);
    facA1 = await makeActor("fac1", "FACULTY", deptA);
    facA2 = await makeActor("fac2", "FACULTY", deptA);
    facB = await makeActor("facb", "FACULTY", deptB);
    subjA = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S1`, name: "Subject A", credits: 4, semester: 1 }))).id;
    subjB = (await createSubject(admin, subjectSchema.parse({ departmentId: deptB, code: `${tag}-S2`, name: "Subject B", credits: 4, semester: 1 }))).id;
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.attendanceSession.deleteMany({ where: { subject: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag.toLowerCase()}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag.toLowerCase()}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  const rows = (a: Actor, filter = {}) => listManagedAssignments(a, filter).then((r) => r.filter((x) => x.subjectCode.startsWith(tag)));

  it("assigns, lists and filters; one faculty can teach many sections and several faculty can share one", async () => {
    const first = await assignFaculty(admin, { facultyId: facA1.userId, subjectId: subjA, sectionId: secA1, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: facA2.userId, subjectId: subjA, sectionId: secA1, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: facA1.userId, subjectId: subjA, sectionId: secA2, academicYear: YEAR });
    expect(first.facultyName).toBe("fac1");

    expect(await rows(admin)).toHaveLength(3);
    expect(await rows(admin, { sectionId: secA1 })).toHaveLength(2);
    expect(await rows(admin, { facultyId: facA1.userId })).toHaveLength(2);
    expect(await rows(admin, { subjectId: subjA, academicYear: YEAR, programId: programA })).toHaveLength(3);
    expect(await rows(admin, { semester: 1 })).toHaveLength(3);
    expect(await rows(admin, { semester: 5 })).toHaveLength(0);
    expect(await rows(admin, { academicYear: "2000-01" })).toHaveLength(0);
  });

  it("rejects a duplicate, a faculty member of another department and an unknown subject offering", async () => {
    await expect(assignFaculty(admin, { facultyId: facA1.userId, subjectId: subjA, sectionId: secA1, academicYear: YEAR })).rejects.toMatchObject({ status: 409 });
    await expect(assignFaculty(admin, { facultyId: facB.userId, subjectId: subjA, sectionId: secA1, academicYear: YEAR })).rejects.toMatchObject({ status: 400 });
    await expect(assignFaculty(admin, { facultyId: facA1.userId, subjectId: subjA, sectionId: secB, academicYear: YEAR })).rejects.toMatchObject({ status: 400 });
  });

  it("is the source the attendance and Academic Operations checks read", async () => {
    const eligible = async () => (await listEligibleFaculty(admin, { subjectId: subjA, sectionId: secA1, academicYear: YEAR })).map((f) => f.id).sort();
    expect(await eligible()).toEqual([facA1.userId, facA2.userId].sort());
    expect((await listAssignments(facA1, { facultyId: facA1.userId })).map((a) => a.sectionId).sort()).toEqual([secA1, secA2].sort());

    await createSession(admin, { subjectId: subjA, sectionId: secA1, semester: 1, academicYear: YEAR, date: "2026-08-03", slot: 1 });
    await expect(createSession(facB, { subjectId: subjA, sectionId: secA1, semester: 1, academicYear: YEAR, date: "2026-08-03", slot: 2 })).rejects.toMatchObject({ status: 403 });
  });

  it("removing an assignment keeps plans and recorded sessions, and ends the faculty member's rights", async () => {
    const plan = await prisma.subjectLecturePlan.create({ data: { subjectId: subjA, sectionId: secA2, academicYear: YEAR, semester: 1, facultyId: facA1.userId, createdById: admin.userId } });
    const target = (await rows(admin, { sectionId: secA2, facultyId: facA1.userId }))[0];
    await removeAssignment(admin, target.id);

    expect(await rows(admin, { sectionId: secA2 })).toHaveLength(0);
    expect(await prisma.subjectLecturePlan.findUnique({ where: { id: plan.id } })).not.toBeNull();
    expect(await prisma.attendanceSession.count({ where: { subjectId: subjA, sectionId: secA1 } })).toBe(1);
    expect((await listEligibleFaculty(admin, { subjectId: subjA, sectionId: secA2, academicYear: YEAR }))).toEqual([]);
    await expect(createSession(facA1, { subjectId: subjA, sectionId: secA2, semester: 1, academicYear: YEAR, date: "2026-08-04", slot: 1 })).rejects.toMatchObject({ status: 403 });
    await expect(removeAssignment(admin, target.id)).rejects.toMatchObject({ status: 404 });
  });

  it("needs Subject Management Manage: attendance Manage alone does not grant it, and the server enforces it", async () => {
    const denied = (fn: () => Promise<unknown>) => expect(fn()).rejects.toMatchObject({ status: 403 });
    const input = { facultyId: facA2.userId, subjectId: subjA, sectionId: secA2, academicYear: YEAR };
    const hod = await makeActor("hod", "HOD_DEAN", deptA);
    for (const actor of [facA1, hod]) {
      await denied(() => assignFaculty(actor, input));
      await denied(() => listManagedAssignments(actor));
      await denied(() => listFaculty(actor));
      await denied(() => getAssignmentOptions(actor));
    }

    // Faculty hold the attendance write grant; with attendance Manage they used to be able to assign.
    const had = await prisma.rolePermission.findMany({ where: { role: "FACULTY", moduleKey: "attendance", action: "MANAGE" } });
    await prisma.rolePermission.createMany({ data: [{ role: "FACULTY", moduleKey: "attendance", action: "MANAGE" }], skipDuplicates: true });
    try {
      expect(await canAccessModule(facA1, "attendance", "MANAGE")).toBe(true);
      await denied(() => assignFaculty(facA1, input));
      const existing = (await rows(admin))[0].id;
      await denied(() => removeAssignment(facA1, existing));
    } finally {
      if (!had.length) await prisma.rolePermission.deleteMany({ where: { role: "FACULTY", moduleKey: "attendance", action: "MANAGE" } });
    }
  });

  it("lets a department manager (Academic Coordinator preset) work only inside their department", async () => {
    expect(await canAccessModule(coordA, "subject-management", "MANAGE")).toBe(true);
    const mine = await assignFaculty(coordA, { facultyId: facA2.userId, subjectId: subjA, sectionId: secA2, academicYear: YEAR });
    expect(mine.sectionId).toBe(secA2);

    const other = await assignFaculty(admin, { facultyId: facB.userId, subjectId: subjB, sectionId: secB, academicYear: YEAR });
    await expect(assignFaculty(coordA, { facultyId: facB.userId, subjectId: subjB, sectionId: secB, academicYear: YEAR })).rejects.toMatchObject({ status: 403 });
    await expect(removeAssignment(coordA, other.id)).rejects.toMatchObject({ status: 403 });

    expect((await rows(coordA)).every((r) => r.subjectId === subjA)).toBe(true);
    expect((await rows(admin)).some((r) => r.subjectId === subjB)).toBe(true);
    const faculty = await listFaculty(coordA);
    expect(faculty.some((f) => f.id === facB.userId)).toBe(false);
    expect(faculty.some((f) => f.id === facA1.userId)).toBe(true);
    expect((await getAssignmentOptions(coordA)).structure.departments.map((d) => d.id)).toEqual([deptA]);
  });
});
