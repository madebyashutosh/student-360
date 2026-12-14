import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { commitAttendanceImport, createSession, getAttendanceOptions, getStudentAttendance, previewAttendanceImport, submitSession } from "@/modules/attendance";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { createStudent, createStudentSchema, reassignDivision } from "@/modules/students";
import { getAreaReferences } from "@/modules/references";
import { archiveOffering, saveOffering } from "@/modules/subjects";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ao-${randomUUID().slice(0, 8)}`;
const YEAR = "2024-25";

describe.skipIf(!configured)("attendance on subject offerings (database)", () => {
  let admin: Actor;
  let subjectId: string;
  let code: string;
  const dept: Record<"A" | "B" | "C", string> = { A: "", B: "", C: "" };
  const batch: Record<"A" | "B" | "A2", string> = { A: "", B: "", A2: "" };
  const division: Record<"A" | "B" | "A2", string> = { A: "", B: "", A2: "" };
  const student: Record<"A" | "B", Actor> = {} as never;
  let offeringB: string;

  const ctx = (k: "A" | "B" | "A2", semester: number) => ({ academicYear: YEAR, semester, batchId: batch[k], divisionId: division[k] });
  const csv = (id: string, date: string) => Buffer.from(["Student ID,Subject Code,Date,Status", `${id},${code},${date},Present`].join("\n"));

  beforeAll(async () => {
    await ensureRegistry();
    admin = await prisma.user
      .create({ data: { id: randomUUID(), name: "admin", email: `${tag}.admin@example.edu`, emailVerified: true } })
      .then(async (u) => {
        await prisma.userRole.create({ data: { userId: u.id, role: "ADMINISTRATOR" } });
        await prisma.userProfile.create({ data: { userId: u.id, status: "ACTIVE" } });
        return { userId: u.id, name: "admin", email: u.email, roles: ["ADMINISTRATOR"], departmentIds: [] } as Actor;
      });
    for (const k of ["A", "B", "C"] as const) dept[k] = (await prisma.department.create({ data: { name: `${tag} ${k}`, code: `${tag}-${k}` } })).id;
    await prisma.semester.createMany({
      data: [
        { departmentId: dept.A, number: 1, name: "Semester 1" },
        { departmentId: dept.A, number: 2, name: "Semester 2" },
        { departmentId: dept.B, number: 3, name: "Semester 3" },
        { departmentId: dept.C, number: 1, name: "Semester 1" },
      ],
    });
    batch.A = (await prisma.batch.create({ data: { departmentId: dept.A, name: "2024-28", admissionYear: 2024 } })).id;
    batch.A2 = (await prisma.batch.create({ data: { departmentId: dept.A, name: "2025-29", admissionYear: 2025 } })).id;
    batch.B = (await prisma.batch.create({ data: { departmentId: dept.B, name: "2023-27", admissionYear: 2023 } })).id;
    division.A = (await prisma.division.create({ data: { batchId: batch.A, name: "A" } })).id;
    division.A2 = (await prisma.division.create({ data: { batchId: batch.A2, name: "A" } })).id;
    division.B = (await prisma.division.create({ data: { batchId: batch.B, name: "A" } })).id;

    // The universal subject is catalogued under department A but offered elsewhere.
    code = `${tag}-UNI`;
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: dept.A, code, name: "Universal Maths", credits: 4, semester: 1 }))).id;
    await saveOffering(admin, subjectId, { departmentId: dept.B, semester: 3 });
    offeringB = (await prisma.subjectOffering.findFirstOrThrow({ where: { subjectId, departmentId: dept.B } })).id;
    // Restricted to batch A only: the 2025 batch of the same department is not covered.
    await prisma.subjectOffering.updateMany({ where: { subjectId, departmentId: dept.A }, data: { batchId: batch.A, scopeKey: `${dept.A}|-|1|${batch.A}|-|-` } });

    for (const k of ["A", "B"] as const) {
      const created = await createStudent(
        admin,
        createStudentSchema.parse({
          name: `Student ${k}`,
          email: `${tag}.s${k}@example.edu`,
          admissionNumber: `${tag}-${k}1`,
          institutionalId: `${tag}-I${k}`,
          admissionYear: k === "A" ? 2024 : 2023,
          accountStatus: "PENDING_ACTIVATION",
          departmentId: dept[k],
          batch: k === "A" ? "2024-28" : "2023-27",
          semester: k === "A" ? 1 : 3,
        }),
      );
      student[k] = { userId: created.id, name: `Student ${k}`, roles: ["STUDENT"], studentId: created.id } as Actor;
      await reassignDivision(admin, { studentIds: [created.id], divisionId: division[k] });
      await allocateSubjects(admin, { subjectIds: [subjectId], semester: k === "A" ? 1 : 3, academicYear: YEAR, studentIds: [created.id] });
    }
  });

  afterAll(async () => {
    const d = { department: { code: { startsWith: tag } } };
    await prisma.attendanceRecord.deleteMany({ where: { session: { batch: d } } });
    await prisma.attendanceSession.deleteMany({ where: { batch: d } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: d } });
    await prisma.subjectOffering.deleteMany({ where: { subject: d } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: d } });
    await prisma.subject.deleteMany({ where: d });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId: { in: Object.values(student).map((s) => s.userId) } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { targetLabel: { contains: tag } } });
    await prisma.division.deleteMany({ where: { batch: d } });
    await prisma.batch.deleteMany({ where: d });
    await prisma.semester.deleteMany({ where: d });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("records attendance for one subject offered in two departments and semesters", async () => {
    const a = await createSession(admin, { subjectId, batchId: batch.A, divisionId: division.A, semester: 1, academicYear: YEAR, date: "2025-01-06", slot: 1 });
    const b = await createSession(admin, { subjectId, batchId: batch.B, divisionId: division.B, semester: 3, academicYear: YEAR, date: "2025-01-06", slot: 1 });
    expect(a.id).not.toBe(b.id);
    await submitSession(admin, a.id, { marks: [{ studentId: student.A.userId, status: "PRESENT" }] });
    await submitSession(admin, b.id, { marks: [{ studentId: student.B.userId, status: "ABSENT" }] });
    const viewA = (await getStudentAttendance(admin, student.A.userId)).semesters.flatMap((s) => s.subjects);
    const viewB = (await getStudentAttendance(admin, student.B.userId)).semesters.flatMap((s) => s.subjects);
    expect(viewA[0]).toMatchObject({ conducted: 1, attended: 1 });
    expect(viewB[0]).toMatchObject({ conducted: 1, attended: 0 });
  });

  it("imports attendance for both offerings", async () => {
    for (const k of ["A", "B"] as const) {
      const file = csv(`${tag}-I${k}`, "2025-02-03");
      const c = ctx(k, k === "A" ? 1 : 3);
      expect((await previewAttendanceImport(admin, c, "x.csv", file)).invalid).toBe(0);
      expect((await commitAttendanceImport(admin, c, "x.csv", file)).sessionsCreated).toBe(1);
    }
  });

  it("rejects a semester, batch or department the subject is not offered to", async () => {
    const base = { subjectId, academicYear: YEAR, date: "2025-03-03", slot: 1 };
    await expect(createSession(admin, { ...base, batchId: batch.B, divisionId: division.B, semester: 1 })).rejects.toMatchObject({ status: 400 });
    await expect(createSession(admin, { ...base, batchId: batch.A, divisionId: division.A, semester: 2 })).rejects.toMatchObject({ status: 400 });
    await expect(createSession(admin, { ...base, batchId: batch.A2, divisionId: division.A2, semester: 1 })).rejects.toMatchObject({ status: 400 });
    const bad = await previewAttendanceImport(admin, ctx("A2", 1), "x.csv", csv(`${tag}-IA`, "2025-03-03"));
    expect(bad.invalid).toBe(1);
  });

  it("lists real relationships on the Attendance and Academic Records landing pages", async () => {
    const attendance = await getAreaReferences(admin, "attendance");
    const subjects = attendance.groups.find((g) => g.key === "subjects");
    expect(subjects?.items.find((i) => i.id === subjectId)).toMatchObject({ href: `/subjects/${subjectId}` });
    expect(attendance.groups.find((g) => g.key === "departments")?.items.some((i) => i.id === dept.B)).toBe(true);
    const academics = await getAreaReferences(admin, "academics");
    expect(academics.groups.map((g) => g.key)).toEqual(["subjects", "departments", "modules"]);
    // A student has no cohort scope, so nothing is listed.
    const own = await getAreaReferences(student.A, "attendance");
    expect(own.groups.filter((g) => g.key !== "modules").every((g) => g.count === 0)).toBe(true);
  });

  it("offers the subject only where an offering exists, and keeps history after archival", async () => {
    const options = await getAttendanceOptions(admin);
    const choice = options.subjects.find((s) => s.id === subjectId);
    expect(choice?.offerings.map((o) => o.departmentId).sort()).toEqual([dept.A, dept.B].sort());
    expect(choice?.offerings.some((o) => o.departmentId === dept.C)).toBe(false);

    await archiveOffering(admin, offeringB);
    await expect(createSession(admin, { subjectId, batchId: batch.B, divisionId: division.B, semester: 3, academicYear: YEAR, date: "2025-04-01", slot: 1 })).rejects.toMatchObject({ status: 400 });
    const historic = (await getStudentAttendance(admin, student.B.userId)).semesters.flatMap((s) => s.subjects);
    expect(historic[0].conducted).toBe(2);
  });
});
