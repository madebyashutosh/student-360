import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { ensureRegistry } from "@/modules/access";
import {
  assignFaculty,
  correctLectureAttendance,
  createSession,
  getAttendanceHistory,
  getLectureAttendance,
  getMySections,
  getSessionDetail,
  getTeacherClasses,
  isTeacherOnly,
  listSessions,
  markLectureAttendance,
} from "@/modules/attendance";
import { createStudent, createStudentSchema } from "@/modules/students";
import { addScheduledClass, removeScheduledClasses } from "./helpers/timetable";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ta-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2024-25";
const PAST = "2025-02-03";
const FUTURE = "2099-06-01";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

describe.skipIf(!configured)("teacher attendance (database)", () => {
  let admin: Actor;
  let teacher: Actor;
  let colleague: Actor;
  let hod: Actor;
  const students: Actor[] = [];
  let deptId: string;
  let secA: string;
  let secB: string;
  let subjectId: string;
  let pastClass: string;
  let futureClass: string;
  let colleagueClass: string;
  let unassignedClass: string;

  const cls = (date: string, sectionId: string, facultyId: string, slot = 1) =>
    addScheduledClass({ departmentId: deptId, subjectId, sectionId, facultyId, createdById: admin.userId, academicYear: YEAR, semester: 1, date, slot }).then((l) => l.id);
  const all = (status: "PRESENT" | "ABSENT") => ({ marks: students.map((s) => ({ studentId: s.userId, status })) });

  beforeAll(async () => {
    await ensureRegistry();
    deptId = (await prisma.department.create({ data: { name: `${tag} D`, code: `${tag}-D` } })).id;
    const programId = (await prisma.program.create({ data: { departmentId: deptId, code: `${tag}-P`, name: `${tag} Program` } })).id;
    secA = (await prisma.section.create({ data: { programId, name: "A", admissionYear: 2024 } })).id;
    secB = (await prisma.section.create({ data: { programId, name: "B", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptId, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    teacher = await makeActor("teacher", "FACULTY", [deptId]);
    colleague = await makeActor("colleague", "FACULTY", [deptId]);
    hod = await makeActor("hod", "HOD_DEAN", [deptId]);
    for (const n of [1, 2, 3]) {
      const created = await createStudent(admin, createStudentSchema.parse({ name: `Learner ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptId, sectionId: secA, semester: 1 }));
      students.push({ userId: created.id, name: `Learner ${n}`, roles: ["STUDENT"], studentId: created.id } as Actor);
    }
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptId, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: students.map((s) => s.userId) });
    await assignFaculty(admin, { facultyId: teacher.userId, subjectId, sectionId: secA, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: colleague.userId, subjectId, sectionId: secB, academicYear: YEAR });
    pastClass = await cls(PAST, secA, teacher.userId);
    futureClass = await cls(FUTURE, secA, teacher.userId);
    colleagueClass = await cls(PAST, secB, colleague.userId, 2);
    // On the teacher's timetable but never assigned to them: a data mistake that must not open the section.
    unassignedClass = await cls("2025-02-04", secB, teacher.userId);
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await removeScheduledClasses(tag);
    await prisma.attendanceCorrection.deleteMany({ where: { session: { subject: dept } } });
    await prisma.attendanceRecord.deleteMany({ where: { session: { subject: dept } } });
    await prisma.attendanceSession.deleteMany({ where: { subject: dept } });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId: { in: students.map((s) => s.userId) } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: { department: { code: { startsWith: tag } } } } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("treats only faculty-only users as teachers", () => {
    expect([isTeacherOnly(teacher), isTeacherOnly(hod), isTeacherOnly(admin)]).toEqual([true, false, false]);
  });

  it("shows a teacher only their own classes, with the state of each", async () => {
    const classes = await getTeacherClasses(teacher, { from: "2025-02-01", to: "2099-12-31" });
    const byId = new Map(classes.map((c) => [c.lectureId, c]));
    expect(byId.has(colleagueClass)).toBe(false);
    expect(byId.get(pastClass)).toMatchObject({ state: "MISSED", students: 3 });
    expect(byId.get(futureClass)?.state).toBe("UPCOMING");
  });

  it("cannot be used to create a class: no timetable entry, no attendance session", async () => {
    const before = await prisma.lectureSession.count({ where: { subjectId } });
    await expect(createSession(teacher, { subjectId, sectionId: secA, semester: 1, academicYear: YEAR, date: "2025-02-05", slot: 1 })).rejects.toMatchObject({ status: 403 });
    // Another teacher's slot on a date the teacher does not teach is refused the same way.
    await expect(createSession(teacher, { subjectId, sectionId: secA, semester: 1, academicYear: YEAR, date: PAST, slot: 2 })).rejects.toMatchObject({ status: 403 });
    expect(await prisma.lectureSession.count({ where: { subjectId } })).toBe(before);
  });

  it("refuses another teacher's class and a section the teacher is not assigned to", async () => {
    await expect(getLectureAttendance(teacher, colleagueClass)).rejects.toMatchObject({ status: 404 });
    await expect(markLectureAttendance(teacher, colleagueClass, all("PRESENT"), true)).rejects.toMatchObject({ status: 404 });
    await expect(markLectureAttendance(teacher, unassignedClass, all("PRESENT"), true)).rejects.toMatchObject({ status: 403 });
    expect((await getLectureAttendance(teacher, unassignedClass)).canMark).toBe(false);
  });

  it("does not open a class that has not been held", async () => {
    await expect(markLectureAttendance(teacher, futureClass, all("PRESENT"), true)).rejects.toMatchObject({ status: 400 });
    expect((await getLectureAttendance(teacher, futureClass)).canMark).toBe(false);
  });

  it("reading creates nothing; a draft keeps the session open; submitting once makes it final", async () => {
    const view = await getLectureAttendance(teacher, pastClass);
    expect(view.roster).toHaveLength(3);
    expect(await prisma.attendanceSession.count({ where: { subjectId, sectionId: secA } })).toBe(0);

    await markLectureAttendance(teacher, pastClass, { marks: [{ studentId: students[0].userId, status: "PRESENT" }] }, false);
    expect((await getTeacherClasses(teacher, { from: PAST, to: PAST }))[0].state).toBe("DRAFT");
    await expect(markLectureAttendance(teacher, pastClass, { marks: [{ studentId: students[0].userId, status: "PRESENT" }] }, true)).rejects.toMatchObject({ status: 400 });

    const full = { marks: [{ studentId: students[0].userId, status: "PRESENT" as const }, { studentId: students[1].userId, status: "ABSENT" as const }, { studentId: students[2].userId, status: "PRESENT" as const }] };
    expect(await markLectureAttendance(teacher, pastClass, full, true)).toMatchObject({ status: "SUBMITTED" });
    await expect(markLectureAttendance(teacher, pastClass, full, true)).rejects.toMatchObject({ status: 409 });
    await expect(markLectureAttendance(teacher, pastClass, full, false)).rejects.toMatchObject({ status: 409 });

    expect(await prisma.attendanceSession.count({ where: { subjectId, sectionId: secA } })).toBe(1);
    const sessionId = (await prisma.attendanceSession.findFirstOrThrow({ where: { subjectId, sectionId: secA } })).id;
    const actions = (await prisma.auditLog.findMany({ where: { targetId: sessionId }, select: { action: true } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["ATTENDANCE_SESSION_CREATED", "ATTENDANCE_SUBMITTED"]));
    const done = (await getTeacherClasses(teacher, { from: PAST, to: PAST }))[0];
    expect(done).toMatchObject({ state: "DONE", present: 2, absent: 1 });
  });

  it("lets the teacher edit submitted attendance, recording every change with the reason", async () => {
    const [absent] = [students[1]];
    await expect(correctLectureAttendance(teacher, futureClass, { changes: [{ studentId: absent.userId, status: "PRESENT" }], reason: "Marked in error" })).rejects.toMatchObject({ status: 409 });
    await expect(correctLectureAttendance(colleague, pastClass, { changes: [{ studentId: absent.userId, status: "PRESENT" }], reason: "Marked in error" })).rejects.toMatchObject({ status: 404 });
    // A no-op change fails the whole edit and leaves nothing behind.
    await expect(correctLectureAttendance(teacher, pastClass, { changes: [{ studentId: absent.userId, status: "PRESENT" }, { studentId: students[0].userId, status: "PRESENT" }], reason: "Marked in error" })).rejects.toMatchObject({ status: 400 });
    expect(await prisma.attendanceCorrection.count({ where: { studentId: absent.userId } })).toBe(0);

    expect(await correctLectureAttendance(teacher, pastClass, { changes: [{ studentId: absent.userId, status: "PRESENT" }], reason: "Arrived late, marked absent by mistake" })).toEqual({ changed: 1 });
    const rows = await prisma.attendanceCorrection.findMany({ where: { studentId: absent.userId } });
    expect(rows).toMatchObject([{ fromStatus: "ABSENT", toStatus: "PRESENT", reason: "Arrived late, marked absent by mistake", correctedById: teacher.userId }]);
    expect((await getTeacherClasses(teacher, { from: PAST, to: PAST }))[0]).toMatchObject({ present: 3, absent: 0 });
    expect((await getLectureAttendance(teacher, pastClass)).canEdit).toBe(true);
  });

  it("keeps sessions of unassigned sections out of reach by id and by list", async () => {
    const session = (await prisma.attendanceSession.findFirstOrThrow({ where: { subjectId, sectionId: secA } })).id;
    await expect(getSessionDetail(colleague, session)).rejects.toMatchObject({ status: 403 });
    expect((await listSessions(colleague, { page: 1 })).items.some((s) => s.id === session)).toBe(false);
    expect((await listSessions(teacher, { page: 1 })).items.some((s) => s.id === session)).toBe(true);
    // Staff with department-wide access keep the institutional view.
    expect((await getSessionDetail(hod, session)).session.id).toBe(session);
  });

  it("lists only assigned sections and their history", async () => {
    expect((await getMySections(teacher)).map((s) => s.sectionId)).toEqual([secA]);
    const mine = await getAttendanceHistory(teacher, { page: 1 });
    expect(mine.items).toHaveLength(1);
    expect(mine.items[0]).toMatchObject({ total: 3, present: 3, status: "SUBMITTED" });
    await expect(getAttendanceHistory(teacher, { sectionId: secB, page: 1 })).rejects.toMatchObject({ status: 403 });
    expect((await getAttendanceHistory(colleague, { page: 1 })).items).toHaveLength(0);
  });
});
