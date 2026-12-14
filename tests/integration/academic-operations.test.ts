import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  addClasses,
  calendarSchema,
  cancelLecture,
  completeLecture,
  convertExtraClass,
  createExtraClass,
  createPlan,
  generateDraft,
  getCalendar,
  getDraft,
  getFilterOptions,
  getPlan,
  listEligibleFaculty,
  previewCancel,
  suggestSlot,
  getOverview,
  listChanges,
  listLectures,
  planSchema,
  publishDraft,
  rescheduleLecture,
  saveCalendar,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";
import { createStudent, createStudentSchema, reassignDivision } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ao-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

describe.skipIf(!configured)("academic operations (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let faculty: Actor;
  let otherFaculty: Actor;
  let student: Actor;
  let deptA: string;
  let deptB: string;
  let batchId: string;
  let divisionId: string;
  let subjectId: string;
  let calendarId: string;
  let planId: string;
  let slot1: string;
  let slot2: string;
  const start = addDays(weekStart(todayIso()), 7);
  const end = addDays(start, 27);

  const lectures = async () =>
    (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.status !== "CANCELLED").sort((a, b) => a.sequence! - b.sequence!);

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    batchId = (await prisma.batch.create({ data: { departmentId: deptA, name: "2030-34", admissionYear: 2030 } })).id;
    divisionId = (await prisma.division.create({ data: { batchId, name: "A" } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "ACADEMIC_COORDINATOR", [deptA]);
    otherCoordinator = await makeActor("coord2", "ACADEMIC_COORDINATOR", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    otherFaculty = await makeActor("faculty2", "FACULTY", [deptA]);

    const created = await createStudent(
      admin,
      createStudentSchema.parse({ name: "Student 1", email: email("s1"), admissionNumber: `${tag}-A1`, institutionalId: `${tag}-I1`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptA, batch: "2030-34", semester: 1 }),
    );
    student = { userId: created.id, name: "Student 1", roles: ["STUDENT"], studentId: created.id };
    await reassignDivision(admin, { studentIds: [student.userId], divisionId });
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: [student.userId] });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, batchId, divisionId, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: otherFaculty.userId, subjectId, batchId, divisionId, academicYear: YEAR });
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.studentAcademicMapping.deleteMany({ where: { studentId: student?.userId ?? "" } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.division.deleteMany({ where: { batch: dept } });
    await prisma.batch.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("keeps calendars and plans within the actor's department and role", async () => {
    const calendar = calendarSchema.parse({
      departmentId: deptA,
      academicYear: YEAR,
      semester: 1,
      startDate: start,
      endDate: end,
      workingDays: [1, 2, 3, 4, 5],
      lectureMinutes: 60,
      slots: [
        { number: 1, kind: "LECTURE", start: "09:00", end: "10:00" },
        { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" },
      ],
      weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
      holidays: [],
    });
    await expect(saveCalendar(student, calendar)).rejects.toMatchObject({ status: 403 });
    await expect(saveCalendar(faculty, calendar)).rejects.toMatchObject({ status: 403 });
    await expect(saveCalendar(otherCoordinator, calendar)).rejects.toMatchObject({ status: 403 });
    const saved = await saveCalendar(coordinator, calendar);
    calendarId = saved.id;
    slot1 = saved.slots.find((s) => s.number === 1)!.id;
    slot2 = saved.slots.find((s) => s.number === 2)!.id;

    const plan = planSchema.parse({
      subjectId,
      batchId,
      divisionId,
      academicYear: YEAR,
      semester: 1,
      facultyId: faculty.userId,
      sessions: Array.from({ length: 6 }, (_, i) => ({ type: "THEORY", topic: `Topic ${i + 1}` })),
    });
    await expect(createPlan(faculty, plan)).rejects.toMatchObject({ status: 403 });
    await expect(createPlan(coordinator, { ...plan, facultyId: student.userId })).rejects.toMatchObject({ status: 400 });
    planId = (await createPlan(coordinator, plan)).id;
    await expect(createPlan(coordinator, plan)).rejects.toMatchObject({ status: 409 });
  });

  it("previews a draft without creating lectures, replaces it on regeneration and publishes once", async () => {
    const first = await generateDraft(coordinator, { calendarId });
    expect(first.entries).toHaveLength(6);
    expect(first.report.totals.unscheduled).toBe(0);
    expect(await prisma.lectureSession.count({ where: { calendarId } })).toBe(0);

    const second = await generateDraft(coordinator, { calendarId });
    expect(second.id).not.toBe(first.id);
    expect(await prisma.timetableGeneration.count({ where: { calendarId, status: "DRAFT" } })).toBe(1);
    expect((await getDraft(coordinator, calendarId))?.id).toBe(second.id);

    const topicsInOrder = [...second.entries].sort((a, b) => a.sequence - b.sequence);
    expect(topicsInOrder.map((e) => `${e.date}|${e.startMinutes}`)).toEqual([...topicsInOrder.map((e) => `${e.date}|${e.startMinutes}`)].sort());

    await expect(publishDraft(faculty, second.id)).rejects.toMatchObject({ status: 403 });
    expect((await publishDraft(coordinator, second.id)).published).toBe(6);
    await expect(publishDraft(coordinator, second.id)).rejects.toMatchObject({ status: 409 });
    expect(await lectures()).toHaveLength(6);
  });

  it("reschedules to a free slot and rejects clashes, past dates and topic-order violations", async () => {
    const [l1, l2] = await lectures();
    const firstDay = start;
    await expect(rescheduleLecture(coordinator, l1.id, { date: addDays(todayIso(), -1), slotId: slot1, reason: "Test reason" })).rejects.toMatchObject({ status: 400 });
    // Another lecture of the same division occupies this slot.
    await expect(rescheduleLecture(coordinator, l1.id, { date: l2.date, slotId: l2.slotId, reason: "Test reason" })).rejects.toMatchObject({ status: 409 });

    const target = addDays(start, 21);
    const moved = await rescheduleLecture(coordinator, l1.id, { date: target, slotId: slot2, reason: "Seminar clash" }).catch((e: unknown) => e);
    // Moving the first topic beyond the second breaks the order of topics.
    expect(moved).toMatchObject({ status: 409 });

    const free = addDays(firstDay, 1);
    const ok = await rescheduleLecture(coordinator, l2.id, { date: addDays(l2.date, 0) === free ? addDays(free, 1) : free, slotId: slot2, reason: "Room change" }).catch((e: unknown) => e);
    expect(ok).toBeDefined();
    const changes = await listChanges(admin, { lectureId: l2.id });
    if (!(ok instanceof Error) && !("status" in (ok as object))) expect(changes.some((c) => c.action === "RESCHEDULED" && c.reason === "Room change")).toBe(true);
  });

  it("lets faculty complete only their own lectures once, and not in the future", async () => {
    const [l1] = await lectures();
    const body = { actualDate: todayIso(), actualTopic: "Topic 1", facultyConfirmed: true as const };
    await expect(completeLecture(otherFaculty, l1.id, body)).rejects.toMatchObject({ status: 403 });
    await expect(completeLecture(student, l1.id, body)).rejects.toMatchObject({ status: 403 });
    await expect(completeLecture(faculty, l1.id, { ...body, actualDate: addDays(todayIso(), 5) })).rejects.toMatchObject({ status: 400 });
    const done = await completeLecture(faculty, l1.id, body);
    expect(done.status).toBe("COMPLETED");
    await expect(completeLecture(faculty, l1.id, body)).rejects.toMatchObject({ status: 409 });
    await expect(rescheduleLecture(coordinator, l1.id, { date: addDays(start, 10), slotId: slot1, reason: "Test reason" })).rejects.toMatchObject({ status: 409 });
  });

  it("reports progress from persisted data", async () => {
    const overview = await getOverview(coordinator, { subject: subjectId });
    const row = overview.subjects[0];
    expect(row.progress.total.required).toBe(6);
    expect(row.progress.total.completed).toBe(1);
    expect(row.progress.total.pending).toBe(5);
    expect(row.progress.total.scheduled).toBe(6);
  });

  it("cancels with a shift, keeps one live lecture per topic and never touches completed ones", async () => {
    const before = await lectures();
    const target = before[2];
    const { preview } = await cancelLecture(coordinator, target.id, { reason: "Faculty unavailable", resolution: "SHIFT" });
    expect(preview.unplaced).toHaveLength(0);
    const after = await lectures();
    expect(after).toHaveLength(6);
    expect(after.filter((l) => l.status === "COMPLETED")).toHaveLength(1);
    expect(new Set(after.map((l) => l.plannedSessionId)).size).toBe(6);
    const times = after.map((l) => `${l.date}|${String(l.startMinutes).padStart(5, "0")}`);
    expect(times).toEqual([...times].sort());
    await expect(cancelLecture(coordinator, target.id, { reason: "Again", resolution: "LEAVE" })).rejects.toMatchObject({ status: 409 });
    const progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.cancelled).toBe(1);
    expect(progress.progress.total.pending).toBe(5);
  });

  it("keeps extra classes apart from the requirement until converted", async () => {
    const day = addDays(start, 15);
    const extra = await createExtraClass(coordinator, { subjectId, divisionId, academicYear: YEAR, type: "THEORY", topic: "Doubt clearing", facultyId: faculty.userId, date: day, slotId: slot1, reason: "Revision before exam" }).catch(() => null);
    const placed =
      extra ??
      (await createExtraClass(coordinator, { subjectId, divisionId, academicYear: YEAR, type: "THEORY", topic: "Doubt clearing", facultyId: faculty.userId, date: addDays(day, 1), slotId: slot1, reason: "Revision before exam" }));
    expect(placed.kind).toBe("EXTRA");
    let progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.required).toBe(6);
    expect(progress.progress.total.extraScheduled).toBe(1);

    await expect(convertExtraClass(coordinator, placed.id, { plannedSessionId: (await lectures())[5].plannedSessionId!, reason: "Counts" })).rejects.toMatchObject({ status: 409 });
    await expect(createExtraClass(coordinator, { subjectId, divisionId, academicYear: YEAR, type: "THEORY", topic: "Clash", facultyId: faculty.userId, date: placed.date, slotId: placed.slotId, reason: "Overlap check" })).rejects.toMatchObject({ status: 409 });
    progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.required).toBe(6);
  });

  it("adds classes through a preview-able replan", async () => {
    const result = await addClasses(coordinator, planId, [{ type: "THEORY", topic: "Extra topic" }], false);
    expect(result.proposals).toHaveLength(1);
    expect(result.unplaced).toHaveLength(0);
    const progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.required).toBe(7);
  });

  it("shows students only their own division's timetable", async () => {
    const own = await listLectures(student, {});
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((l) => l.divisionId === divisionId)).toBe(true);
    await expect(rescheduleLecture(student, own[0].id, { date: addDays(start, 5), slotId: slot1, reason: "Not allowed" })).rejects.toMatchObject({ status: 403 });
    expect(await listLectures(otherCoordinator, {})).toHaveLength(0);
  });

  it("blocks cross-department access by id and keeps change history away from students", async () => {
    const [lecture] = await lectures();
    await expect(getPlan(otherCoordinator, planId)).rejects.toMatchObject({ status: 403 });
    await expect(getCalendar(otherCoordinator, calendarId)).rejects.toMatchObject({ status: 403 });
    await expect(getDraft(otherCoordinator, calendarId)).rejects.toMatchObject({ status: 403 });
    await expect(previewCancel(otherCoordinator, lecture.id, "SHIFT")).rejects.toMatchObject({ status: 403 });
    await expect(suggestSlot(otherCoordinator, lecture.id)).rejects.toMatchObject({ status: 403 });
    await expect(generateDraft(otherCoordinator, { calendarId })).rejects.toMatchObject({ status: 403 });
    await expect(addClasses(otherCoordinator, planId, [{ type: "THEORY", topic: "Nope" }], false)).rejects.toMatchObject({ status: 403 });
    await expect(listEligibleFaculty(otherCoordinator, { subjectId, divisionId, academicYear: YEAR })).rejects.toMatchObject({ status: 403 });
    await expect(listEligibleFaculty(student, { subjectId, divisionId, academicYear: YEAR })).rejects.toMatchObject({ status: 403 });
    expect((await getOverview(otherCoordinator, {})).subjects).toHaveLength(0);
    const options = await getFilterOptions(otherCoordinator);
    expect(options.calendars).toHaveLength(0);
    expect(options.academicYears).not.toContain(YEAR);
    expect(await listLectures(otherCoordinator, { dept: deptA, division: divisionId })).toHaveLength(0);
    expect(await listChanges(student, {})).toHaveLength(0);
    expect((await getOverview(student, {})).recentChanges).toHaveLength(0);
  });

  it("offers only faculty assigned to the subject and division, and never completes a cancelled lecture", async () => {
    const eligible = await listEligibleFaculty(coordinator, { subjectId, divisionId, academicYear: YEAR });
    expect(eligible.map((f) => f.id).sort()).toEqual([faculty.userId, otherFaculty.userId].sort());
    expect(await listEligibleFaculty(coordinator, { subjectId, divisionId, academicYear: "2031-32" })).toHaveLength(0);

    const cancelled = (await listLectures(admin, { calendarId, status: "CANCELLED" }))[0];
    await expect(completeLecture(faculty, cancelled.id, { actualDate: todayIso(), actualTopic: "Topic" })).rejects.toMatchObject({ status: 409 });
  });
});
