import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { getClassProgress, saveClassProgress } from "@/modules/academic-operations";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { ensureRegistry } from "@/modules/access";
import { assignFaculty, getAttendanceAnalytics, markLectureAttendance } from "@/modules/attendance";
import { createStudent, createStudentSchema } from "@/modules/students";
import { addScheduledClass, removeScheduledClasses } from "./helpers/timetable";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `cp-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2024-25";
const RANGE = { from: "2025-01-01", to: "2025-03-01" };
const FUTURE = "2099-06-01";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = [], extra: Partial<Actor> = {}) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds, ...extra } satisfies Actor;
}

describe.skipIf(!configured)("class progress and attendance analytics (database)", () => {
  let admin: Actor;
  let teacher: Actor;
  let colleague: Actor;
  let hod: Actor;
  let outsiderHod: Actor;
  let mentor: Actor;
  let studentActor: Actor;
  const students: Actor[] = [];
  let deptId: string;
  let secA: string;
  let secB: string;
  let subjectId: string;
  let planned: { s1a: string; s1b: string; s2a: string; s2b: string; t1: string; t2: string };
  const lectures: Record<"first" | "second" | "draft" | "none" | "cancelled" | "future" | "colleague", string> = {} as never;

  const cls = (date: string, sectionId: string, facultyId: string, slot = 1) =>
    addScheduledClass({ departmentId: deptId, subjectId, sectionId, facultyId, createdById: admin.userId, academicYear: YEAR, semester: 1, date, slot }).then((l) => l.id);
  const marks = (list: Actor[], status: "PRESENT" | "ABSENT", except?: Actor) => ({ marks: list.map((s) => ({ studentId: s.userId, status: s === except ? (status === "PRESENT" ? ("ABSENT" as const) : ("PRESENT" as const)) : status })) });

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
    const otherDept = (await prisma.department.create({ data: { name: `${tag} O`, code: `${tag}-O` } })).id;
    outsiderHod = await makeActor("outsider", "HOD_DEAN", [otherDept]);
    studentActor = await makeActor("viewer", "STUDENT");
    for (const n of [1, 2, 3, 4]) {
      const created = await createStudent(admin, createStudentSchema.parse({ name: `Learner ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptId, sectionId: n === 4 ? secB : secA, semester: 1 }));
      students.push({ userId: created.id, name: `Learner ${n}`, roles: ["STUDENT"], studentId: created.id } as Actor);
    }
    mentor = await makeActor("mentor", "MENTOR", [deptId], { assignedStudentIds: [students[0].userId] });
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptId, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: students.map((s) => s.userId) });
    await assignFaculty(admin, { facultyId: teacher.userId, subjectId, sectionId: secA, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: colleague.userId, subjectId, sectionId: secB, academicYear: YEAR });

    lectures.first = await cls("2025-02-03", secA, teacher.userId);
    lectures.second = await cls("2025-02-04", secA, teacher.userId);
    lectures.draft = await cls("2025-02-05", secA, teacher.userId);
    lectures.none = await cls("2025-02-06", secA, teacher.userId);
    lectures.cancelled = await cls("2025-02-07", secA, teacher.userId);
    lectures.future = await cls(FUTURE, secA, teacher.userId);
    lectures.colleague = await cls("2025-02-03", secB, colleague.userId, 2);

    // A section syllabus: topic 1 has two subtopics planned for lecture 1; topic 2 has two for lecture 2 (one needs two sessions).
    const plan = await prisma.subjectLecturePlan.create({ data: { subjectId, sectionId: secA, academicYear: YEAR, semester: 1, facultyId: teacher.userId, createdById: admin.userId } });
    const [p1, p2] = await Promise.all([1, 2].map((sequence) => prisma.plannedLectureSession.create({ data: { planId: plan.id, sequence, type: "THEORY", topic: `Lecture ${sequence}` } })));
    const topic = (sequence: number, name: string) => prisma.sectionPlanTopic.create({ data: { planId: plan.id, sequence, name, type: "THEORY", moduleTitle: "Unit 1" } });
    const sub = (topicId: string, sequence: number, name: string, plannedSessionId: string, expectedSessions = 1) => prisma.sectionPlanSubtopic.create({ data: { planId: plan.id, topicId, sequence, name, type: "THEORY", plannedSessionId, expectedSessions } }).then((r) => r.id);
    const t1 = await topic(1, "Sorting");
    const t2 = await topic(2, "Graphs");
    planned = { t1: t1.id, t2: t2.id, s1a: await sub(t1.id, 1, "Bubble sort", p1.id), s1b: await sub(t1.id, 2, "Merge sort", p1.id), s2a: await sub(t2.id, 1, "BFS", p2.id), s2b: await sub(t2.id, 2, "Dijkstra", p2.id, 2) };
    await prisma.lectureSession.update({ where: { id: lectures.first }, data: { planId: plan.id, plannedSessionId: p1.id } });
    await prisma.lectureSession.update({ where: { id: lectures.second }, data: { planId: plan.id, plannedSessionId: p2.id } });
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

  describe("class progress", () => {
    const save = (id: string, body: Partial<Parameters<typeof saveClassProgress>[2]> = {}, actor = teacher) => saveClassProgress(actor, id, { actualDate: "2025-02-03", subtopics: [], extras: [], ...body });
    const standing = (v: Awaited<ReturnType<typeof getClassProgress>>, id: string) => v.topics.flatMap((t) => t.subtopics).find((s) => s.id === id)?.standing;

    it("does not complete a topic when only one subtopic was covered, and keeps the plan unchanged", async () => {
      const before = await prisma.sectionPlanSubtopic.findMany({ where: { topic: { planId: (await prisma.subjectLecturePlan.findFirstOrThrow({ where: { subjectId } })).id } }, orderBy: { name: "asc" } });
      const view = await save(lectures.first, { subtopics: [{ id: planned.s1a }] });
      expect(standing(view, planned.s1a)).toBe("COMPLETED_HERE");
      expect(standing(view, planned.s1b)).toBe("NOT_COVERED");
      expect(view.topics.find((t) => t.id === planned.t1)).toMatchObject({ standing: "PARTIAL", completed: 1, total: 2, plannedHere: true });
      const after = await prisma.sectionPlanSubtopic.findMany({ where: { topic: { planId: before[0].planId } }, orderBy: { name: "asc" } });
      expect(after).toEqual(before);
    });

    it("records subtopics planned for other lectures and keeps planned and actual apart", async () => {
      const view = await save(lectures.first, { subtopics: [{ id: planned.s1a }, { id: planned.s2a }] });
      expect(standing(view, planned.s2a)).toBe("COMPLETED_HERE");
      const rec = await prisma.teachingProgressRecord.findFirstOrThrow({ where: { subtopicId: planned.s2a, voidedAt: null } });
      expect(rec).toMatchObject({ lectureId: lectures.first, completedById: teacher.userId });
      expect(rec.plannedSessionId).not.toBe((await prisma.lectureSession.findUniqueOrThrow({ where: { id: lectures.first } })).plannedSessionId);
    });

    it("never records the same subtopic twice, including two saves at once", async () => {
      await expect(save(lectures.second, { actualDate: "2025-02-04", subtopics: [{ id: planned.s1a }] })).rejects.toMatchObject({ status: 409 });
      const results = await Promise.allSettled([save(lectures.second, { actualDate: "2025-02-04", subtopics: [{ id: planned.s1b }] }), save(lectures.draft, { actualDate: "2025-02-05", subtopics: [{ id: planned.s1b }] })]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await prisma.teachingProgressRecord.count({ where: { subtopicId: planned.s1b, isFinal: true, voidedAt: null } })).toBe(1);
    });

    it("lets a multi-session subtopic be covered in part, but not a single-session one", async () => {
      await expect(save(lectures.draft, { actualDate: "2025-02-05", subtopics: [{ id: planned.s2a, complete: false }] })).rejects.toMatchObject({ status: 400 });
      const view = await save(lectures.second, { actualDate: "2025-02-04", subtopics: [{ id: planned.s1b }, { id: planned.s2b, complete: false }] });
      expect(standing(view, planned.s2b)).toBe("PARTIAL_HERE");
    });

    it("keeps extra topics and notes, supports editing, and audits every real change once", async () => {
      const first = await save(lectures.first, { subtopics: [{ id: planned.s1a }, { id: planned.s2a }], extras: [{ topicName: "Guest talk", subtopicName: "Industry sorting" }, { topicName: "Recap" }], note: "Ran long" });
      expect(first.extras.map((e) => e.topicName)).toEqual(["Guest talk", "Recap"]);
      expect(first.note).toBe("Ran long");
      const audits = () => prisma.auditLog.count({ where: { action: "CLASS_PROGRESS_SAVED", targetId: lectures.first } });
      const afterEdit = await audits();
      // The same content again changes nothing and leaves no new history.
      await save(lectures.first, { subtopics: [{ id: planned.s1a }, { id: planned.s2a }], extras: [{ topicName: "Recap" }, { topicName: "Guest talk", subtopicName: "Industry sorting" }], note: "Ran long" });
      expect(await audits()).toBe(afterEdit);
      const edited = await save(lectures.first, { subtopics: [{ id: planned.s1a }], extras: [{ topicName: "Recap" }], note: "Ran long" });
      expect(edited.extras.map((e) => e.topicName)).toEqual(["Recap"]);
      expect(standing(edited, planned.s2a)).toBe("NOT_COVERED");
      expect(await audits()).toBe(afterEdit + 1);
      // Removed rows are voided, not deleted: the earlier account stays readable.
      expect(await prisma.classExtraCoverage.count({ where: { progress: { lectureId: lectures.first }, voidedAt: { not: null } } })).toBe(1);
      expect(await prisma.teachingProgressRecord.count({ where: { lectureId: lectures.first, subtopicId: planned.s2a, voidedAt: { not: null }, voidedById: teacher.userId } })).toBeGreaterThan(0);
      expect(edited.history.length).toBeGreaterThan(1);
    });

    it("works after attendance was submitted", async () => {
      await markLectureAttendance(teacher, lectures.first, marks(students.slice(0, 3), "PRESENT"), true);
      const view = await save(lectures.first, { subtopics: [{ id: planned.s1a }], note: "After attendance" });
      expect(view.note).toBe("After attendance");
    });

    it("is limited to the class's own teacher and to classes that were held", async () => {
      await expect(save(lectures.first, {}, colleague)).rejects.toMatchObject({ status: 403 });
      await expect(save(lectures.first, {}, hod)).rejects.toMatchObject({ status: 403 });
      await expect(save(lectures.future, { actualDate: "2025-02-03" })).rejects.toMatchObject({ status: 403 });
      await expect(save(lectures.first, { actualDate: FUTURE })).rejects.toMatchObject({ status: 400 });
      await expect(save(lectures.first, { subtopics: [{ id: randomUUID() }] })).rejects.toMatchObject({ status: 400 });
      expect((await getClassProgress(hod, lectures.first)).canEdit).toBe(false);
      await expect(getClassProgress(studentActor, lectures.first)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("attendance analytics", () => {
    beforeAll(async () => {
      // first: 3 present of 3 (submitted above). second: one absent. draft: saved only. cancelled: submitted, then cancelled.
      await markLectureAttendance(teacher, lectures.second, marks(students.slice(0, 3), "PRESENT", students[2]), true);
      await markLectureAttendance(teacher, lectures.draft, { marks: [{ studentId: students[0].userId, status: "PRESENT" }] }, false);
      await markLectureAttendance(teacher, lectures.cancelled, marks(students.slice(0, 3), "ABSENT"), true);
      await prisma.lectureSession.update({ where: { id: lectures.cancelled }, data: { status: "CANCELLED" } });
      await markLectureAttendance(colleague, lectures.colleague, marks([students[3]], "ABSENT"), true);
    });

    it("counts only submitted attendance of held classes, without double counting", async () => {
      const a = await getAttendanceAnalytics(teacher, RANGE);
      expect(a.scope).toBe("TEACHER");
      expect(a.overall).toMatchObject({ sessions: 2, students: 3, marked: 6, attended: 5 });
      expect(a.overall.percent).toBeCloseTo(83.3, 0);
      expect(a.excludedSessions).toBe(1);
      expect(a.weekly.reduce((n, p) => n + p.marked, 0)).toBe(a.overall.marked);
      expect(a.monthly.reduce((n, p) => n + p.sessions, 0)).toBe(2);
      expect(a.distribution.reduce((n, b) => n + b.count, 0)).toBe(3);
      expect(a.sessions).toHaveLength(2);
    });

    it("reports missing submissions apart from absences", async () => {
      const a = await getAttendanceAnalytics(teacher, RANGE);
      const byLecture = new Map(a.missing.map((m) => [m.lectureId, m.state]));
      expect(byLecture.get(lectures.draft)).toBe("DRAFT");
      expect(byLecture.get(lectures.none)).toBe("NOT_STARTED");
      expect(byLecture.has(lectures.first)).toBe(false);
      expect(byLecture.has(lectures.cancelled)).toBe(false);
      expect(byLecture.has(lectures.future)).toBe(false);
      // The draft's one saved mark did not turn into an absence or a presence.
      expect(a.overall.marked).toBe(6);
    });

    it("flags students against a configurable minimum", async () => {
      const a = await getAttendanceAnalytics(teacher, { ...RANGE, threshold: 80 });
      expect(a.threshold).toEqual({ value: 80, source: "custom" });
      expect(a.lowStudents.map((s) => s.studentId)).toEqual([students[2].userId]);
      expect(a.lowStudents[0]).toMatchObject({ attended: 1, marked: 2, percent: 50 });
      const none = await getAttendanceAnalytics(teacher, { ...RANGE, threshold: 40 });
      expect(none.lowTotal).toBe(0);
      const byStatus = await getAttendanceAnalytics(teacher, { ...RANGE, status: "ABSENT" });
      expect(byStatus.studentsListed.map((s) => s.studentId)).toEqual([students[2].userId]);
    });

    it("limits a teacher to their own sections and hides batch and institution filters", async () => {
      await expect(getAttendanceAnalytics(teacher, { ...RANGE, section: secB })).rejects.toMatchObject({ status: 403 });
      await expect(getAttendanceAnalytics(teacher, { ...RANGE, batch: 2024 })).rejects.toMatchObject({ status: 403 });
      const a = await getAttendanceAnalytics(teacher, RANGE);
      expect(a.options.canFilterBatch).toBe(false);
      expect(a.options.sections.map((s) => s.id)).toEqual([secA]);
      expect(a.missing.every((m) => m.sectionName === "A")).toBe(true);
    });

    it("gives HoDs their department, administrators everything, and outsiders nothing", async () => {
      const [h, adm, out] = await Promise.all([getAttendanceAnalytics(hod, RANGE), getAttendanceAnalytics(admin, RANGE), getAttendanceAnalytics(outsiderHod, RANGE)]);
      expect(h.scope).toBe("DEPARTMENT");
      expect(h.overall.students).toBe(4);
      expect(h.sections).toHaveLength(2);
      expect(adm.scope).toBe("ALL");
      expect(adm.overall.students).toBe(4);
      expect(out.overall.sessions).toBe(0);
      expect(out.missing).toEqual([]);
      const secOnly = await getAttendanceAnalytics(hod, { ...RANGE, section: secB });
      expect(secOnly.overall).toMatchObject({ sessions: 1, students: 1, percent: 0 });
    });

    it("shows a mentor only assigned students and no class-level gaps", async () => {
      const a = await getAttendanceAnalytics(mentor, RANGE);
      expect(a.scope).toBe("MENTOR");
      expect(a.overall).toMatchObject({ students: 1, marked: 2, attended: 2 });
      expect(a.missing).toEqual([]);
    });

    it("refuses students and rejects an over-long range", async () => {
      await expect(getAttendanceAnalytics(studentActor, RANGE)).rejects.toMatchObject({ status: 403 });
      await expect(getAttendanceAnalytics(admin, { from: "2020-01-01", to: "2025-03-01" })).rejects.toMatchObject({ status: 400 });
    });

    it("returns an empty, valid result when nothing was submitted", async () => {
      const a = await getAttendanceAnalytics(teacher, { from: "2024-01-01", to: "2024-01-31" });
      expect(a.overall).toMatchObject({ sessions: 0, percent: null });
      expect(a.weekly).toEqual([]);
    });
  });
});
