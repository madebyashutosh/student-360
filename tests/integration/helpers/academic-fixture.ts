import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import { calendarSchema, createPlan, generateDraft, planSchema, publishDraft, saveCalendar } from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";
import { createStudent, createStudentSchema } from "@/modules/students";
import { createVersion, createVersionSchema, publishVersion, saveTeachingPlan, saveTeachingPlanSchema } from "@/modules/subjects";

export const YEAR = "2030-31";

export async function makeActor(tag: string, name: string, role: Actor["roles"][number], departmentIds: string[] = []): Promise<Actor> {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds };
}

const tree = saveTeachingPlanSchema.parse({
  tree: { modules: [{ title: "Module 1", topics: [{ name: "Basics", type: "THEORY", subtopics: [{ name: "Basic 1", plannedLecture: 1, type: "THEORY", expectedSessions: 2 }, { name: "Basic 2", plannedLecture: 2, type: "THEORY" }, { name: "Basic 3", plannedLecture: 3, type: "THEORY" }] }] }] },
}).tree;

/**
 * Isolated academic-operations data for the security and acceptance tests: two departments, two sections of department A
 * (one taught by `faculty`, one by `faculty2`), a flat and a structured plan, one published timetable, and one actor of every
 * role that matters. Nothing here is a real student or faculty record; `cleanup` removes it all.
 */
export async function setupAcademicFixture(tag: string) {
  await ensureRegistry();
  const start = addDays(weekStart(todayIso()), 7);
  const deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
  const deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
  const programId = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
  const sectionA = (await prisma.section.create({ data: { programId, name: "A", admissionYear: 2024 } })).id;
  const sectionB = (await prisma.section.create({ data: { programId, name: "B", admissionYear: 2024 } })).id;
  await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
  const a = (n: string, role: Actor["roles"][number], d: string[] = []) => makeActor(tag, n, role, d);
  const admin = await a("admin", "ADMINISTRATOR");
  const coordinator = await a("coord", "ACADEMIC_COORDINATOR", [deptA]);
  const hod = await a("hod", "HOD_DEAN", [deptA]);
  const coordinatorB = await a("coordb", "ACADEMIC_COORDINATOR", [deptB]);
  const hodB = await a("hodb", "HOD_DEAN", [deptB]);
  const faculty = await a("faculty", "FACULTY", [deptA]);
  const faculty2 = await a("faculty2", "FACULTY", [deptA]);
  const mkStudent = async (n: string, sectionId: string): Promise<Actor> => {
    const s = await createStudent(admin, createStudentSchema.parse({ name: n, email: `${tag}.${n}@example.edu`, admissionNumber: `${tag}-${n}`, institutionalId: `${tag}-I-${n}`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptA, sectionId, semester: 1 }));
    return { userId: s.id, name: n, email: `${tag}.${n}@example.edu`, roles: ["STUDENT"], studentId: s.id };
  };
  const student = await mkStudent("stua", sectionA);
  const studentB = await mkStudent("stub", sectionB);

  const flatSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-F1`, name: "Flat", credits: 4, semester: 1 }))).id;
  const structuredSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S1`, name: "Structured", credits: 4, semester: 1 }))).id;
  await allocateSubjects(admin, { subjectIds: [flatSubject, structuredSubject], semester: 1, academicYear: YEAR, studentIds: [student.userId, studentB.userId] }).catch(() => undefined);
  for (const subjectId of [flatSubject, structuredSubject]) {
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: sectionA, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: faculty2.userId, subjectId, sectionId: sectionB, academicYear: YEAR });
  }
  const calendar = await saveCalendar(
    coordinator,
    calendarSchema.parse({
      departmentId: deptA, academicYear: YEAR, semester: 1, startDate: start, endDate: addDays(start, 27), workingDays: [1, 2, 3, 4, 5], lectureMinutes: 60,
      slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }, { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" }, { number: 3, kind: "LECTURE", start: "11:15", end: "12:15" }],
      weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2, 3].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
      holidays: [{ name: "College day", kind: "HOLIDAY", startDate: addDays(start, 9), endDate: addDays(start, 9) }],
      sectionIds: [sectionA, sectionB],
    }),
  );
  const version = await createVersion(admin, structuredSubject, createVersionSchema.parse({}));
  await saveTeachingPlan(coordinator, version.id, saveTeachingPlanSchema.parse({ tree }));
  await publishVersion(coordinator, version.id, { changeSummary: "First release" });
  const mkPlan = async (subjectId: string, sectionId: string, facultyId: string, extra: Record<string, unknown>) => (await createPlan(coordinator, planSchema.parse({ subjectId, sectionId, academicYear: YEAR, semester: 1, facultyId, ...extra }))).id;
  const flatPlanA = await mkPlan(flatSubject, sectionA, faculty.userId, { sessions: [1, 2, 3, 4].map((n) => ({ type: "THEORY", topic: `Flat ${n}` })) });
  const structuredPlanA = await mkPlan(structuredSubject, sectionA, faculty.userId, { versionId: version.id });
  const flatPlanB = await mkPlan(flatSubject, sectionB, faculty2.userId, { sessions: [1, 2, 3].map((n) => ({ type: "THEORY", topic: `Flat B ${n}` })) });
  const draft = await generateDraft(coordinator, { calendarId: calendar.id });
  await publishDraft(coordinator, draft.id);

  const dept = { department: { code: { startsWith: tag } } };
  return {
    tag, start, deptA, deptB, sectionA, sectionB, flatSubject, structuredSubject, flatPlanA, structuredPlanA, flatPlanB,
    calendarId: calendar.id, slots: calendar.slots.filter((s) => s.kind === "LECTURE").sort((x, y) => x.number - y.number).map((s) => s.id),
    actors: { admin, coordinator, hod, coordinatorB, hodB, faculty, faculty2, student, studentB },
    async cleanup() {
      await prisma.teachingProgressRecord.deleteMany({ where: { plan: { subject: dept } } });
      await prisma.lectureSession.deleteMany({ where: { subject: dept } });
      await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
      await prisma.calendarImport.deleteMany({ where: { calendar: dept } });
      await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
      await prisma.semesterCalendar.deleteMany({ where: dept });
      await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
      await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
      await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
      await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
      await prisma.subject.deleteMany({ where: dept });
      await prisma.studentAcademicMapping.deleteMany({ where: { studentId: { in: [student.userId, studentB.userId] } } });
      await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
      await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
      await prisma.section.deleteMany({ where: { program: dept } });
      await prisma.program.deleteMany({ where: dept });
      await prisma.semester.deleteMany({ where: dept });
      await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
    },
  };
}
export type AcademicFixture = Awaited<ReturnType<typeof setupAcademicFixture>>;
