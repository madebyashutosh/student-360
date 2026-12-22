import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  assignFaculty,
  commitAttendanceImport,
  correctRecord,
  createSession,
  getEligibilityReport,
  getStudentAttendance,
  listThresholds,
  previewAttendanceImport,
  saveThreshold,
  submitSession,
  thresholdSchema,
} from "@/modules/attendance";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { addScheduledClass, removeScheduledClasses } from "./helpers/timetable";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `at-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2024-25";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

describe.skipIf(!configured)("attendance (database)", () => {
  let admin: Actor;
  let faculty: Actor;
  let otherFaculty: Actor;
  let hodOther: Actor;
  let s1: Actor;
  let s2: Actor;
  let deptA: string;
  let deptB: string;
  let sectionId: string;
  let subjectId: string;
  const ids = [`${tag}-I1`, `${tag}-I2`];

  const mark = (a: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED", b: "PRESENT" | "ABSENT" | "LATE" | "EXCUSED") => ({
    marks: [
      { studentId: s1.userId, status: a },
      { studentId: s2.userId, status: b },
    ],
  });
  const addClass = (date: string, slot = 1, facultyId = faculty.userId) =>
    addScheduledClass({ departmentId: deptA, subjectId, sectionId, facultyId, createdById: admin.userId, academicYear: YEAR, semester: 1, date, slot });
  const session = (date: string, slot = 1) => ({ subjectId, sectionId, semester: 1, academicYear: YEAR, date, slot });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    const programId = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    sectionId = (await prisma.section.create({ data: { programId, name: "A", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    otherFaculty = await makeActor("faculty2", "FACULTY", [deptA]);
    hodOther = await makeActor("hod", "HOD_DEAN", [deptB]);

    const mk = async (n: number) => {
      const created = await createStudent(
        admin,
        createStudentSchema.parse({
          name: `Student ${n}`,
          email: email(`s${n}`),
          admissionNumber: `${tag}-A${n}`,
          institutionalId: ids[n - 1],
          admissionYear: 2024,
          accountStatus: "PENDING_ACTIVATION",
          departmentId: deptA,
          sectionId: sectionId,
          semester: 1,
        }),
      );
      return { userId: created.id, name: `Student ${n}`, roles: ["STUDENT"], studentId: created.id } as Actor;
    };
    s1 = await mk(1);
    s2 = await mk(2);
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: [s1.userId, s2.userId] });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId, academicYear: YEAR });
    // The teacher's timetable: attendance can only be recorded for classes that are on it.
    for (const date of ["2025-01-06", "2025-01-08", "2025-01-09", "2025-01-10"]) await addClass(date);
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await removeScheduledClasses(tag);
    await prisma.attendanceCorrection.deleteMany({ where: { session: { subject: dept } } });
    await prisma.attendanceRecord.deleteMany({ where: { session: { subject: dept } } });
    await prisma.attendanceSession.deleteMany({ where: { subject: dept } });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.attendanceThreshold.deleteMany({ where: { OR: [{ department: { code: { startsWith: tag } } }, { subject: dept }] } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId: { in: [s1.userId, s2.userId] } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: { department: { code: { startsWith: tag } } } } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("returns the same session for the same subject, section, date and number", async () => {
    const a = await createSession(faculty, session("2025-01-06"));
    const b = await createSession(faculty, session("2025-01-06"));
    expect(b.id).toBe(a.id);
    expect(await prisma.attendanceSession.count({ where: { subjectId, sessionDate: new Date("2025-01-06T00:00:00Z") } })).toBe(1);
  });

  it("limits faculty to assigned subjects and sections", async () => {
    await expect(createSession(otherFaculty, session("2025-01-07"))).rejects.toMatchObject({ status: 403 });
  });

  it("does not count open sessions, and refuses to submit an incomplete roster", async () => {
    const open = await createSession(faculty, session("2025-01-08"));
    const before = await getStudentAttendance(admin, s1.userId);
    expect(before.semesters.flatMap((s) => s.subjects).every((s) => s.conducted === 0)).toBe(true);
    await expect(submitSession(faculty, open.id, { marks: [{ studentId: s1.userId, status: "PRESENT" }] })).rejects.toMatchObject({ status: 400 });
  });

  it("calculates attendance from submitted sessions and never classes zero sessions as below", async () => {
    const first = await createSession(faculty, session("2025-01-09"));
    const second = await createSession(faculty, session("2025-01-10"));
    await submitSession(faculty, first.id, mark("PRESENT", "ABSENT"));
    await submitSession(faculty, second.id, mark("LATE", "EXCUSED"));
    const rec = await getStudentAttendance(admin, s1.userId);
    const subject = rec.semesters.flatMap((s) => s.subjects).find((s) => s.subjectId === subjectId);
    expect(subject).toMatchObject({ attended: 2, conducted: 2, percent: 100 });
    expect(subject?.status).toBe("NOT_EVALUATED");
    const other = await getStudentAttendance(admin, s2.userId);
    expect(other.semesters.flatMap((s) => s.subjects).find((s) => s.subjectId === subjectId)).toMatchObject({ attended: 0, conducted: 2, percent: 0 });
  });

  it("keeps threshold history and evaluates against the current value", async () => {
    await saveThreshold(admin, thresholdSchema.parse({ level: "SUBJECT", subjectId, minPercent: 50 }));
    await saveThreshold(admin, thresholdSchema.parse({ level: "SUBJECT", subjectId, minPercent: 80 }));
    const history = (await listThresholds(admin, { history: true })).filter((t) => t.subjectId === subjectId);
    expect(history).toHaveLength(2);
    expect(history.filter((t) => t.effectiveTo === null)).toHaveLength(1);
    await expect(saveThreshold(admin, thresholdSchema.parse({ level: "SUBJECT", subjectId, minPercent: 80 }))).rejects.toBeTruthy();
    const rec = await getStudentAttendance(admin, s2.userId);
    expect(rec.semesters.flatMap((s) => s.subjects).find((s) => s.subjectId === subjectId)?.status).toBe("BELOW_THRESHOLD");
    await expect(saveThreshold(faculty, thresholdSchema.parse({ level: "SUBJECT", subjectId, minPercent: 10 }))).rejects.toMatchObject({ status: 403 });
  });

  it("records corrections without overwriting history", async () => {
    const s = await prisma.attendanceSession.findFirstOrThrow({ where: { subjectId, sessionDate: new Date("2025-01-09T00:00:00Z") } });
    await correctRecord(faculty, s.id, { studentId: s2.userId, status: "PRESENT", reason: "Marked in error" });
    const rows = await prisma.attendanceCorrection.findMany({ where: { sessionId: s.id } });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ fromStatus: "ABSENT", toStatus: "PRESENT", reason: "Marked in error" });
    const rec = await getStudentAttendance(admin, s2.userId);
    expect(rec.semesters.flatMap((s) => s.subjects).find((x) => x.subjectId === subjectId)).toMatchObject({ attended: 1, conducted: 2, percent: 50 });
    expect(rec.corrections).toHaveLength(1);
  });

  it("lets students see only their own attendance", async () => {
    await expect(getStudentAttendance(s1, s1.userId)).resolves.toBeTruthy();
    await expect(getStudentAttendance(s1, s2.userId)).rejects.toMatchObject({ status: 403 });
  });

  it("keeps other departments out", async () => {
    await expect(getStudentAttendance(hodOther, s1.userId)).rejects.toMatchObject({ status: 403 });
    const report = await getEligibilityReport(hodOther, {}, "subject");
    expect(JSON.stringify(report)).not.toContain(ids[0]);
  });

  it("imports whole sessions once and reports a second import as duplicates", async () => {
    const ctx = { academicYear: YEAR, semester: 1, sectionId };
    const file = (rows: string[]) => Buffer.from(["Student ID,Subject Code,Date,Status", ...rows].join("\n"));
    const good = file([`${ids[0]},${tag}-CS1,2025-02-03,Present`, `${ids[1]},${tag}-CS1,2025-02-03,absent`]);
    const preview = await previewAttendanceImport(faculty, ctx, "a.csv", good);
    expect(preview.invalid).toBe(0);
    const outcome = await commitAttendanceImport(faculty, ctx, "a.csv", good);
    expect(outcome.sessionsCreated).toBe(1);
    const duplicate = await previewAttendanceImport(faculty, ctx, "a.csv", good);
    expect(duplicate.duplicates).toBe(2);
    await expect(commitAttendanceImport(faculty, ctx, "a.csv", good)).rejects.toMatchObject({ status: 400 });
    expect(await prisma.attendanceSession.count({ where: { subjectId, sessionDate: new Date("2025-02-03T00:00:00Z") } })).toBe(1);

    const partial = file([`${ids[0]},${tag}-CS1,2025-02-04,Present`]);
    const bad = await previewAttendanceImport(faculty, ctx, "b.csv", partial);
    expect(bad.invalid).toBeGreaterThan(0);
    await expect(commitAttendanceImport(faculty, ctx, "b.csv", partial)).rejects.toMatchObject({ status: 400 });

    await expect(previewAttendanceImport(otherFaculty, ctx, "a.csv", file([`${ids[0]},${tag}-CS1,2025-02-05,Present`, `${ids[1]},${tag}-CS1,2025-02-05,Present`])).then((p) => p.invalid)).resolves.toBeGreaterThan(0);
  });
});
