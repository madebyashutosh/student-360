import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  calendarSchema,
  createPlan,
  generateDraft,
  getSectionDates,
  listLectures,
  planSchema,
  publishDraft,
  saveCalendar,
  saveSectionDates,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `sd-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2031-32";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

describe.skipIf(!configured)("section calendar date overrides (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let faculty: Actor;
  let student: Actor;
  let deptA: string;
  let deptB: string;
  let secA: string;
  let secB: string;
  let secOther: string;
  let subjectId: string;
  let calendarId: string;
  const start = addDays(weekStart(todayIso()), 7);
  const end = addDays(start, 27);
  const customStart = addDays(start, 14);
  const customEnd = addDays(end, 14);

  const dates = async () => Object.fromEntries((await getSectionDates(coordinator, calendarId)).sections.map((s) => [s.sectionId, s]));

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    const programA = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-PA`, name: `${tag} PA` } })).id;
    const programB = (await prisma.program.create({ data: { departmentId: deptB, code: `${tag}-PB`, name: `${tag} PB` } })).id;
    secA = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    secB = (await prisma.section.create({ data: { programId: programA, name: "B", admissionYear: 2024 } })).id;
    secOther = (await prisma.section.create({ data: { programId: programB, name: "X", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "ACADEMIC_COORDINATOR", [deptA]);
    otherCoordinator = await makeActor("coord2", "ACADEMIC_COORDINATOR", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    student = await makeActor("student", "STUDENT", [deptA]);
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: secA, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId: secB, academicYear: YEAR });
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  const calendarInput = (startDate: string, endDate: string, extra: Record<string, unknown> = {}) =>
    calendarSchema.parse({
      departmentId: deptA,
      academicYear: YEAR,
      semester: 1,
      startDate,
      endDate,
      workingDays: [1, 2, 3, 4, 5],
      lectureMinutes: 60,
      slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }],
      weekly: [1, 2, 3, 4, 5].map((weekday) => ({ weekday, slotNumber: 1, pattern: "ANY" })),
      holidays: [],
      ...extra,
    });

  it("attaches sections that inherit the defaults, and rejects other roles and departments", async () => {
    await expect(saveCalendar(student, calendarInput(start, end))).rejects.toMatchObject({ status: 403 });
    calendarId = (await saveCalendar(coordinator, calendarInput(start, end, { sectionIds: [secA, secB] }))).id;
    const rows = await dates();
    expect(rows[secA]).toMatchObject({ startDate: start, endDate: end, custom: false });
    expect(rows[secB]).toMatchObject({ startDate: start, endDate: end, custom: false });
    await expect(saveCalendar(coordinator, calendarInput(start, end, { sectionIds: [secOther] }))).rejects.toMatchObject({ status: 400 });
    for (const actor of [student, faculty, otherCoordinator]) {
      await expect(saveSectionDates(actor, calendarId, { sectionIds: [secA], startDate: customStart, endDate: null, acknowledgeImpact: false })).rejects.toMatchObject({ status: 403 });
    }
  });

  it("overrides dates independently, validates ranges and resets to the defaults", async () => {
    await expect(saveSectionDates(coordinator, calendarId, { sectionIds: [secB], startDate: end, endDate: start, acknowledgeImpact: false })).rejects.toMatchObject({ status: 400 });
    await saveSectionDates(coordinator, calendarId, { sectionIds: [secB], startDate: customStart, endDate: null, acknowledgeImpact: false });
    expect((await dates())[secB]).toMatchObject({ startDate: customStart, endDate: end, custom: true });
    await saveSectionDates(coordinator, calendarId, { sectionIds: [secB], startDate: customStart, endDate: customEnd, acknowledgeImpact: false });
    expect((await dates())[secB]).toMatchObject({ startDate: customStart, endDate: customEnd, custom: true });

    // Changing the calendar defaults moves inherited sections only.
    const newEnd = addDays(end, 7);
    await saveCalendar(coordinator, calendarInput(start, newEnd));
    const rows = await dates();
    expect(rows[secA]).toMatchObject({ endDate: newEnd, custom: false });
    expect(rows[secB]).toMatchObject({ startDate: customStart, endDate: customEnd, custom: true });

    await saveSectionDates(coordinator, calendarId, { sectionIds: [secB], startDate: null, endDate: null, acknowledgeImpact: false });
    expect((await dates())[secB]).toMatchObject({ startDate: start, endDate: newEnd, custom: false });
    const actions = (await prisma.auditLog.findMany({ where: { actorLabel: { startsWith: `${tag}.` }, action: { startsWith: "SCHEDULE_SECTION_DATES" } } })).map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["SCHEDULE_SECTION_DATES_CREATED", "SCHEDULE_SECTION_DATES_UPDATED", "SCHEDULE_SECTION_DATES_RESET"]));
  });

  it("generates within each section's window, and needs acknowledgement before dates exclude published lectures", async () => {
    await saveSectionDates(coordinator, calendarId, { sectionIds: [secB], startDate: customStart, endDate: customEnd, acknowledgeImpact: false });
    for (const sectionId of [secA, secB]) {
      await createPlan(
        coordinator,
        planSchema.parse({ subjectId, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, sessions: Array.from({ length: 6 }, (_, i) => ({ type: "THEORY", topic: `Topic ${i + 1}` })) }),
      );
    }
    const draft = await generateDraft(coordinator, { calendarId });
    const range = await dates();
    for (const entry of draft.entries) {
      const window = range[entry.sectionId];
      expect(entry.date >= window.startDate && entry.date <= window.endDate).toBe(true);
    }
    // Both sections share one faculty member, so no two lectures may overlap.
    expect(new Set(draft.entries.map((e) => `${e.date}|${e.startMinutes}`)).size).toBe(draft.entries.length);

    await publishDraft(coordinator, draft.id);
    const live = await listLectures(admin, { calendarId, kind: "BASELINE" });
    const before = live.map((l) => `${l.id}|${l.date}|${l.status}`).sort();

    const narrow = { sectionIds: [secA], startDate: null, endDate: addDays(start, 2), acknowledgeImpact: false };
    await expect(saveSectionDates(coordinator, calendarId, narrow)).rejects.toMatchObject({ status: 409, details: { impact: expect.anything() } });
    expect((await dates())[secA].custom).toBe(false);

    await saveSectionDates(coordinator, calendarId, { ...narrow, acknowledgeImpact: true });
    const after = (await listLectures(admin, { calendarId, kind: "BASELINE" })).map((l) => `${l.id}|${l.date}|${l.status}`).sort();
    expect(after).toEqual(before);
  });

  it("does not create duplicate live lectures when published concurrently", async () => {
    const draft = await generateDraft(coordinator, { calendarId });
    const results = await Promise.allSettled([publishDraft(coordinator, draft.id), publishDraft(coordinator, draft.id)]);
    expect(results.filter((r) => r.status === "fulfilled").length).toBeLessThanOrEqual(1);
    const live = await prisma.lectureSession.groupBy({ by: ["plannedSessionId"], where: { calendarId, kind: "BASELINE", status: { in: ["SCHEDULED", "COMPLETED"] } }, _count: true });
    expect(live.every((g) => g._count === 1)).toBe(true);
  });
});
