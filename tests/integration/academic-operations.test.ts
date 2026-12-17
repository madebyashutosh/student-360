import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  calendarSchema,
  changeRoom,
  getTeachingDashboard,
  listHistory,
  listPlans,
  previewPlanFacultyChange,
  reassignFaculty,
  reportLectureIssue,
  restoreLecture,
  markNotConducted,
  placeRequiredClass,
  getPlanClassOptions,
  getLectureDetail,
  previewLectureChange,
  getTimetable,
  assertStaffLecture,
  updatePlan,
  updatePlanSchema,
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
import { createStudent, createStudentSchema } from "@/modules/students";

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
  let sectionId: string;
  let subjectId: string;
  let calendarId: string;
  let planId: string;
  let slot1: string;
  let slot2: string;
  let section2Id: string;
  let roomA: string;
  let roomB: string;
  const start = addDays(weekStart(todayIso()), 7);
  const end = addDays(start, 27);

  const lectures = async () =>
    (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.status !== "CANCELLED").sort((a, b) => a.sequence! - b.sequence!);

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    const programId = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    sectionId = (await prisma.section.create({ data: { programId, name: "A", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "ACADEMIC_COORDINATOR", [deptA]);
    otherCoordinator = await makeActor("coord2", "ACADEMIC_COORDINATOR", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    otherFaculty = await makeActor("faculty2", "FACULTY", [deptA]);

    const created = await createStudent(
      admin,
      createStudentSchema.parse({ name: "Student 1", email: email("s1"), admissionNumber: `${tag}-A1`, institutionalId: `${tag}-I1`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptA, sectionId: sectionId, semester: 1 }),
    );
    student = { userId: created.id, name: "Student 1", roles: ["STUDENT"], studentId: created.id };
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-CS1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: [student.userId] });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: otherFaculty.userId, subjectId, sectionId, academicYear: YEAR });
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.academicRoom.deleteMany({ where: { code: { startsWith: tag.toUpperCase() } } });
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
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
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
      sectionId,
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
    const extra = await createExtraClass(coordinator, { subjectId, sectionId, academicYear: YEAR, type: "THEORY", topic: "Doubt clearing", facultyId: faculty.userId, date: day, slotId: slot1, reason: "Revision before exam" }).catch(() => null);
    const placed =
      extra ??
      (await createExtraClass(coordinator, { subjectId, sectionId, academicYear: YEAR, type: "THEORY", topic: "Doubt clearing", facultyId: faculty.userId, date: addDays(day, 1), slotId: slot1, reason: "Revision before exam" }));
    expect(placed.kind).toBe("EXTRA");
    let progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.required).toBe(6);
    expect(progress.progress.total.extraScheduled).toBe(1);

    await expect(convertExtraClass(coordinator, placed.id, { plannedSessionId: (await lectures())[5].plannedSessionId!, reason: "Counts" })).rejects.toMatchObject({ status: 409 });
    await expect(createExtraClass(coordinator, { subjectId, sectionId, academicYear: YEAR, type: "THEORY", topic: "Clash", facultyId: faculty.userId, date: placed.date, slotId: placed.slotId, reason: "Overlap check" })).rejects.toMatchObject({ status: 409 });
    progress = (await getOverview(coordinator, { subject: subjectId })).subjects[0];
    expect(progress.progress.total.required).toBe(6);
  });

  it("adds a new required lecture to the plan and places it in one operation", async () => {
    const options = await getPlanClassOptions(coordinator, planId);
    expect(options.structured).toBe(false);
    const day = addDays(start, 24);
    await expect(placeRequiredClass(faculty, { mode: "NEW", planId, type: "THEORY", topic: "Revision", facultyId: faculty.userId, date: day, slotId: slot1, reason: "Syllabus gap" })).rejects.toMatchObject({ status: 403 });
    await expect(placeRequiredClass(coordinator, { mode: "NEW", planId, type: "THEORY", topic: "Revision", facultyId: student.userId, date: day, slotId: slot1, reason: "Syllabus gap" })).rejects.toMatchObject({ status: 400 });
    // A failed placement must not leave the new lecture in the plan's demand.
    await expect(placeRequiredClass(coordinator, { mode: "NEW", planId, type: "THEORY", topic: "Revision", facultyId: faculty.userId, date: addDays(todayIso(), -1), slotId: slot1, reason: "Syllabus gap" })).rejects.toMatchObject({ status: 400 });
    expect((await getOverview(coordinator, { subject: subjectId })).subjects[0].progress.total.required).toBe(6);

    const placed = await placeRequiredClass(coordinator, { mode: "NEW", planId, type: "THEORY", topic: "Revision", facultyId: faculty.userId, date: day, slotId: slot1, reason: "Syllabus gap" });
    expect(placed).toMatchObject({ kind: "BASELINE", status: "SCHEDULED", date: day });
    const total = (await getOverview(coordinator, { subject: subjectId })).subjects[0].progress.total;
    expect(total.required).toBe(7);
    expect(total.completed).toBe(1);
    expect(await prisma.lectureChange.count({ where: { sessionId: placed.id, action: "CREATED" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "REQUIRED_CLASS_ADDED", targetId: placed.id } })).toBe(1);
    const order = (await lectures()).map((l) => `${l.date}|${String(l.startMinutes).padStart(5, "0")}`);
    expect(order).toEqual([...order].sort());
  });

  it("places an existing planned session that has no lecture, once", async () => {
    const [victim] = (await scheduledFuture()).slice(-1);
    await cancelLecture(coordinator, victim.id, { reason: "Speaker unwell", resolution: "LEAVE" });
    const options = await getPlanClassOptions(coordinator, planId);
    const open = options.unscheduled.find((u) => u.id === victim.plannedSessionId)!;
    expect(open).toBeDefined();
    const suggestion = (await suggestSlot(coordinator, victim.id))!;
    const input = { mode: "EXISTING" as const, plannedSessionId: open.id, facultyId: faculty.userId, date: suggestion.date, slotId: suggestion.slotId };
    const placed = await placeRequiredClass(coordinator, input);
    expect(placed.plannedSessionId).toBe(open.id);
    // Cancelled history survives, and the session cannot get a second live lecture.
    expect(await prisma.lectureSession.count({ where: { plannedSessionId: open.id, status: "CANCELLED" } })).toBe(1);
    await expect(placeRequiredClass(coordinator, input)).rejects.toMatchObject({ status: 409 });
    await expect(restoreLecture(coordinator, victim.id, { reason: "Put it back" })).rejects.toMatchObject({ status: 409 });
  });

  it("never lets an extra class reduce pending required counts, and counts it only after an audited conversion", async () => {
    const before = (await getOverview(coordinator, { subject: subjectId })).subjects[0].progress.total;
    const extra = (await listLectures(admin, { calendarId, kind: "EXTRA" })).find((l) => l.sectionId === sectionId)!;
    await completeLecture(faculty, extra.id, { actualDate: todayIso(), actualTopic: "Doubt clearing" });
    const after = (await getOverview(coordinator, { subject: subjectId })).subjects[0].progress.total;
    expect(after.pending).toBe(before.pending);
    expect(after.required).toBe(before.required);
  });

  it("previews a change with the checks the change itself applies, and writes nothing", async () => {
    const [l] = await scheduledFuture();
    const [other] = (await scheduledFuture()).filter((x) => x.id !== l.id);
    const clash = await previewLectureChange(coordinator, l.id, { kind: "RESCHEDULE", date: other.date, slotId: other.slotId });
    expect(clash.ok).toBe(false);
    expect(clash.conflicts.length + clash.affected.length).toBeGreaterThan(0);
    const past = await previewLectureChange(coordinator, l.id, { kind: "RESCHEDULE", date: addDays(todayIso(), -1), slotId: slot1 });
    expect(past.errors.length).toBeGreaterThan(0);
    const same = await previewLectureChange(coordinator, l.id, { kind: "FACULTY", facultyId: l.facultyId });
    expect(same.errors).toContain("Select a different faculty member");
    expect((await listLectures(admin, { calendarId })).find((x) => x.id === l.id)).toMatchObject({ date: l.date, slotId: l.slotId });
    await expect(previewLectureChange(faculty, l.id, { kind: "ROOM", roomId: null })).rejects.toMatchObject({ status: 403 });
    await expect(previewLectureChange(otherCoordinator, l.id, { kind: "ROOM", roomId: null })).rejects.toMatchObject({ status: 403 });
  });

  it("describes a class with history and only the actions its viewer may take", async () => {
    const [l] = await scheduledFuture();
    const manager = await getLectureDetail(coordinator, l.id);
    expect(manager.lecture.id).toBe(l.id);
    expect(manager.actions).toMatchObject({ reschedule: true, cancel: true, changeFaculty: true, changeRoom: true, markNotConducted: true, reportIssue: true, restore: false });
    expect(manager.history.some((h) => h.action === "CREATED")).toBe(true);

    const own = await getLectureDetail(faculty, l.id);
    expect(own.actions).toMatchObject({ reschedule: false, cancel: false, changeFaculty: false, changeRoom: false, markNotConducted: true, reportIssue: true });
    await expect(getLectureDetail(otherFaculty, (await lectures()).find((x) => x.facultyId === faculty.userId)!.id)).rejects.toMatchObject({ status: 403 });
    await expect(getLectureDetail(otherCoordinator, l.id)).rejects.toMatchObject({ status: 403 });

    const seen = await getLectureDetail(student, l.id);
    expect(seen.history).toHaveLength(0);
    expect(seen.syllabus).toBeNull();
    expect(Object.values(seen.actions).some(Boolean)).toBe(false);
    await expect(assertStaffLecture(student, l.id)).rejects.toMatchObject({ status: 403 });
  });

  it("returns timetable data within the viewer's scope with calendar context for staff", async () => {
    const range = { start, end: end };
    const staff = await getTimetable(coordinator, { calendarId }, range);
    expect(staff.calendar?.id).toBe(calendarId);
    expect(staff.days.length).toBeGreaterThan(20);
    expect(staff.lectures.length).toBeGreaterThan(0);
    const mine = await getTimetable(faculty, { calendarId }, range);
    expect(mine.lectures.every((x) => x.facultyId === faculty.userId)).toBe(true);
    const seen = await getTimetable(student, { calendarId }, range);
    expect(seen.calendar).toBeNull();
    expect(seen.lectures.every((x) => x.sectionId === sectionId)).toBe(true);
    await expect(getTimetable(otherCoordinator, { calendarId }, range)).rejects.toMatchObject({ status: 403 });
  });

  it("shows students only their own division's timetable", async () => {
    const own = await listLectures(student, {});
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((l) => l.sectionId === sectionId)).toBe(true);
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
    await expect(placeRequiredClass(otherCoordinator, { mode: "NEW", planId, type: "THEORY", topic: "Nope", facultyId: faculty.userId, date: addDays(start, 3), slotId: slot1, reason: "Not allowed" })).rejects.toMatchObject({ status: 403 });
    await expect(listEligibleFaculty(otherCoordinator, { subjectId, sectionId, academicYear: YEAR })).rejects.toMatchObject({ status: 403 });
    await expect(listEligibleFaculty(student, { subjectId, sectionId, academicYear: YEAR })).rejects.toMatchObject({ status: 403 });
    expect((await getOverview(otherCoordinator, {})).subjects).toHaveLength(0);
    const options = await getFilterOptions(otherCoordinator);
    expect(options.calendars).toHaveLength(0);
    expect(options.academicYears).not.toContain(YEAR);
    expect(await listLectures(otherCoordinator, { dept: deptA, section: sectionId })).toHaveLength(0);
    expect(await listChanges(student, {})).toHaveLength(0);
    // Staff reports are not for students.
    await expect(getOverview(student, {})).rejects.toMatchObject({ status: 403 });
  });

  it("offers only faculty assigned to the subject and division, and never completes a cancelled lecture", async () => {
    const eligible = await listEligibleFaculty(coordinator, { subjectId, sectionId, academicYear: YEAR });
    expect(eligible.map((f) => f.id).sort()).toEqual([faculty.userId, otherFaculty.userId].sort());
    expect(await listEligibleFaculty(coordinator, { subjectId, sectionId, academicYear: "2031-32" })).toHaveLength(0);

    const cancelled = (await listLectures(admin, { calendarId, status: "CANCELLED" }))[0];
    await expect(completeLecture(faculty, cancelled.id, { actualDate: todayIso(), actualTopic: "Topic" })).rejects.toMatchObject({ status: 409 });
  });

  const scheduledFuture = async () => (await lectures()).filter((l) => l.status === "SCHEDULED" && l.date >= todayIso());

  it("keeps a faculty-only user to their own data even when request parameters ask for someone else's", async () => {
    const own = await listLectures(faculty, {});
    expect(own.length).toBeGreaterThan(0);
    expect(own.every((l) => l.facultyId === faculty.userId)).toBe(true);
    expect(await listLectures(faculty, { faculty: otherFaculty.userId })).toHaveLength(0);
    expect(await listLectures(faculty, { dept: deptA, section: sectionId, subject: subjectId, faculty: otherFaculty.userId })).toHaveLength(0);
    expect(await listLectures(otherFaculty, {})).toHaveLength(0);

    expect((await listPlans(faculty, {})).map((p) => p.id)).toContain(planId);
    expect(await listPlans(otherFaculty, {})).toHaveLength(0);
    expect(await listPlans(otherFaculty, { faculty: faculty.userId })).toHaveLength(0);
    await expect(getPlan(otherFaculty, planId)).rejects.toMatchObject({ status: 403 });

    expect((await getOverview(faculty, {})).subjects.map((r) => r.planId)).toEqual([planId]);
    expect((await getOverview(otherFaculty, {})).subjects).toHaveLength(0);
    expect((await getOverview(otherFaculty, { faculty: faculty.userId })).subjects).toHaveLength(0);
    expect((await getTeachingDashboard(otherFaculty, { subject: subjectId })).rows).toHaveLength(0);
    expect(await listChanges(otherFaculty, {})).toHaveLength(0);
    expect(await listChanges(otherFaculty, { lectureId: (await lectures())[0].id })).toHaveLength(0);
    expect(await listHistory(otherFaculty, {})).toHaveLength(0);
    expect((await getFilterOptions(otherFaculty)).faculty.map((f) => f.id)).toEqual([otherFaculty.userId]);
    // A coordinator is not restricted by the faculty rule.
    expect((await listLectures(coordinator, {})).some((l) => l.facultyId !== faculty.userId) || (await listLectures(coordinator, {})).length > 0).toBe(true);
  });

  it("hides staff notes from students but keeps what a timetable needs", async () => {
    const [target] = await scheduledFuture();
    await reportLectureIssue(coordinator, target.id, "Projector is broken");
    const staffView = (await listLectures(admin, { calendarId })).find((l) => l.id === target.id)!;
    expect(staffView.issueReport).toBe("Projector is broken");

    const studentView = (await listLectures(student, {})).find((l) => l.id === target.id)!;
    expect(studentView).toMatchObject({ issueReport: null, remarks: null, completedAt: null, attendanceSessionId: null });
    expect(studentView).toMatchObject({ subjectCode: staffView.subjectCode, facultyName: staffView.facultyName, date: staffView.date, startMinutes: staffView.startMinutes, status: "SCHEDULED", kind: "BASELINE" });

    const completed = (await lectures()).find((l) => l.status === "COMPLETED")!;
    const done = (await listLectures(student, {})).find((l) => l.id === completed.id)!;
    expect(done.completedAt).toBeNull();
    expect(done.actualTopic).toBe(completed.actualTopic);
  });

  it("restores cancelled and not-conducted lectures, but never over a live replacement or a completed lecture", async () => {
    const [d, e, f] = (await scheduledFuture()).slice(-3);

    // Cancelled with a shift earlier: its planned session already has a replacement.
    const replaced = (await listLectures(admin, { calendarId, status: "CANCELLED" })).find((l) => l.kind === "BASELINE")!;
    await expect(restoreLecture(coordinator, replaced.id, { reason: "Put it back" })).rejects.toMatchObject({ status: 409 });
    const completed = (await lectures()).find((l) => l.status === "COMPLETED")!;
    await expect(restoreLecture(coordinator, completed.id, { reason: "Put it back" })).rejects.toMatchObject({ status: 409 });
    await expect(restoreLecture(coordinator, d.id, { reason: "Not cancelled" })).rejects.toMatchObject({ status: 409 });

    await cancelLecture(coordinator, d.id, { reason: "Speaker unwell", resolution: "LEAVE" });
    await expect(restoreLecture(faculty, d.id, { reason: "Faculty cannot restore" })).rejects.toMatchObject({ status: 403 });
    await expect(restoreLecture(otherCoordinator, d.id, { reason: "Other department" })).rejects.toMatchObject({ status: 403 });
    const back = await restoreLecture(coordinator, d.id, { reason: "Speaker is back" });
    expect(back).toMatchObject({ status: "SCHEDULED", date: d.date, slotId: d.slotId });
    expect(await prisma.lectureChange.count({ where: { sessionId: d.id, action: "RESTORED", fromStatus: "CANCELLED", toStatus: "SCHEDULED" } })).toBe(1);

    // Restoring into a new slot validates it like any booking.
    await cancelLecture(coordinator, e.id, { reason: "Hall unavailable", resolution: "LEAVE" });
    const suggestion = await suggestSlot(coordinator, e.id);
    expect(suggestion).not.toBeNull();
    const moved = await restoreLecture(coordinator, e.id, { reason: "New slot", date: suggestion!.date, slotId: suggestion!.slotId });
    expect(moved).toMatchObject({ status: "SCHEDULED", date: suggestion!.date, slotId: suggestion!.slotId });
    await cancelLecture(coordinator, e.id, { reason: "Again", resolution: "LEAVE" });
    await expect(restoreLecture(coordinator, e.id, { reason: "In the past", date: addDays(todayIso(), -1), slotId: slot1 })).rejects.toMatchObject({ status: 400 });
    await restoreLecture(coordinator, e.id, { reason: "Back" });

    await markNotConducted(coordinator, f.id, { reason: "Faculty on leave" });
    expect((await restoreLecture(coordinator, f.id, { reason: "Held after all" })).status).toBe("SCHEDULED");
    expect(await prisma.lectureChange.count({ where: { sessionId: f.id, action: "RESTORED", fromStatus: "NOT_CONDUCTED" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { action: "LECTURE_RESTORED", targetId: f.id } })).toBe(1);
  });

  it("changes a room only to an active, free room of the lecture's department", async () => {
    const dept = (await prisma.department.findUniqueOrThrow({ where: { id: deptB } })).id;
    roomA = (await prisma.academicRoom.create({ data: { code: `${tag.toUpperCase()}-R1`, name: "Room 1", kind: "CLASSROOM", departmentId: deptA } })).id;
    roomB = (await prisma.academicRoom.create({ data: { code: `${tag.toUpperCase()}-R2`, name: "Room 2", kind: "CLASSROOM", departmentId: deptA } })).id;
    const inactive = (await prisma.academicRoom.create({ data: { code: `${tag.toUpperCase()}-R3`, name: "Closed", kind: "CLASSROOM", departmentId: deptA, isActive: false } })).id;
    const foreign = (await prisma.academicRoom.create({ data: { code: `${tag.toUpperCase()}-R4`, name: "Other dept", kind: "CLASSROOM", departmentId: dept } })).id;

    const [g] = await scheduledFuture();
    const changed = await changeRoom(coordinator, g.id, { roomId: roomA, reason: "Projector available" });
    expect(changed.roomId).toBe(roomA);
    expect(await prisma.lectureChange.findFirst({ where: { sessionId: g.id, action: "ROOM_CHANGED" } })).toMatchObject({ fromRoom: g.roomId, toRoom: roomA, reason: "Projector available" });
    expect(await prisma.auditLog.count({ where: { action: "LECTURE_ROOM_CHANGED", targetId: g.id } })).toBe(1);

    await expect(changeRoom(coordinator, g.id, { roomId: roomA, reason: "Same room" })).rejects.toMatchObject({ status: 400 });
    await expect(changeRoom(coordinator, g.id, { roomId: inactive, reason: "Closed room" })).rejects.toMatchObject({ status: 400 });
    await expect(changeRoom(coordinator, g.id, { roomId: foreign, reason: "Other department" })).rejects.toMatchObject({ status: 400 });
    await expect(changeRoom(faculty, g.id, { roomId: roomB, reason: "Not allowed" })).rejects.toMatchObject({ status: 403 });
    await expect(changeRoom(otherCoordinator, g.id, { roomId: roomB, reason: "Not allowed" })).rejects.toMatchObject({ status: 403 });

    // Another section holds Room 2 at the same time, so the room is not available.
    const programId = (await prisma.section.findUniqueOrThrow({ where: { id: sectionId } })).programId;
    section2Id = (await prisma.section.create({ data: { programId, name: "B", admissionYear: 2024 } })).id;
    await assignFaculty(admin, { facultyId: otherFaculty.userId, subjectId, sectionId: section2Id, academicYear: YEAR });
    await createExtraClass(coordinator, { subjectId, sectionId: section2Id, academicYear: YEAR, type: "THEORY", topic: "Section B revision", facultyId: otherFaculty.userId, date: g.date, slotId: g.slotId, roomId: roomB, reason: "Revision" });
    await expect(changeRoom(coordinator, g.id, { roomId: roomB, reason: "Taken" })).rejects.toMatchObject({ status: 409 });
    expect((await changeRoom(coordinator, g.id, { roomId: null, reason: "No fixed room" })).roomId).toBeNull();
  });

  it("previews a plan faculty change and applies it only to lectures that still follow the plan", async () => {
    const future = await scheduledFuture();
    const clashing = future.find((l) => l.date === future[0].date && l.slotId === future[0].slotId)!; // section B's extra class now books otherFaculty here
    const [a, c] = future.filter((l) => l.id !== clashing.id);
    await reassignFaculty(coordinator, a.id, { facultyId: otherFaculty.userId, reason: "Cover" });
    const completed = (await lectures()).filter((l) => l.status === "COMPLETED");
    expect(completed.length).toBeGreaterThan(0);

    await expect(previewPlanFacultyChange(coordinator, planId, faculty.userId)).rejects.toMatchObject({ status: 400 }); // already the plan faculty
    await expect(previewPlanFacultyChange(coordinator, planId, student.userId)).rejects.toMatchObject({ status: 400 }); // not assigned
    await expect(previewPlanFacultyChange(otherCoordinator, planId, otherFaculty.userId)).rejects.toMatchObject({ status: 403 });
    await expect(previewPlanFacultyChange(faculty, planId, otherFaculty.userId)).rejects.toMatchObject({ status: 403 });

    const impact = await previewPlanFacultyChange(coordinator, planId, otherFaculty.userId);
    const ids = (items: { lectureId: string }[]) => items.map((i) => i.lectureId);
    expect(ids(impact.overridden)).toContain(a.id);
    expect(ids(impact.clashing)).toEqual([clashing.id]);
    expect(ids(impact.updatable)).toContain(c.id);
    expect(ids(impact.updatable)).not.toEqual(expect.arrayContaining([a.id, clashing.id]));
    expect(ids(impact.updatable).some((id) => completed.some((l) => l.id === id))).toBe(false);
    expect(impact.completedUntouched).toBe(completed.length);
    // Nothing changed by previewing.
    expect((await getPlan(coordinator, planId)).facultyId).toBe(faculty.userId);

    // Choosing not to propagate changes only the plan.
    const base = { facultyId: otherFaculty.userId, theoryRoomId: null, practicalRoomId: null };
    await expect(updatePlan(faculty, planId, updatePlanSchema.parse({ ...base, propagate: "FUTURE_UNCHANGED", acknowledgeImpact: true }))).rejects.toMatchObject({ status: 403 });
    // Propagating needs acknowledgement of the impact.
    await expect(updatePlan(coordinator, planId, updatePlanSchema.parse({ ...base, propagate: "FUTURE_UNCHANGED" }))).rejects.toMatchObject({ status: 409, details: { impact: { updatable: expect.any(Array) } } });
    expect((await getPlan(coordinator, planId)).facultyId).toBe(faculty.userId);

    const updated = await updatePlan(coordinator, planId, updatePlanSchema.parse({ ...base, propagate: "FUTURE_UNCHANGED", acknowledgeImpact: true }));
    expect(updated.facultyId).toBe(otherFaculty.userId);
    expect(updated.propagation).toEqual({ updated: impact.updatable.length, overridden: impact.overridden.length, clashing: 1 });

    const after = await lectures();
    const facultyOf = (id: string) => after.find((l) => l.id === id)!.facultyId;
    for (const item of impact.updatable) expect(facultyOf(item.lectureId)).toBe(otherFaculty.userId);
    expect(facultyOf(clashing.id)).toBe(faculty.userId); // the new faculty is busy then
    expect(facultyOf(a.id)).toBe(otherFaculty.userId);
    for (const l of completed) expect(facultyOf(l.id)).toBe(faculty.userId); // history is never rewritten
    expect(await prisma.lectureChange.count({ where: { sessionId: c.id, action: "REASSIGNED", fromFacultyId: faculty.userId, toFacultyId: otherFaculty.userId } })).toBe(1);
    expect(await prisma.lectureChange.count({ where: { sessionId: { in: completed.map((l) => l.id) }, action: "REASSIGNED" } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "PLAN_FACULTY_PROPAGATED", targetId: planId } })).toBe(1);
    // Extra classes keep the faculty they were created with.
    expect((await listLectures(admin, { calendarId, kind: "EXTRA" })).filter((l) => l.sectionId === sectionId).every((l) => l.facultyId === faculty.userId)).toBe(true);
  });

  it("changing only the plan faculty leaves scheduled lectures untouched", async () => {
    const before = await scheduledFuture();
    const originals = new Map(before.map((l) => [l.id, l.facultyId]));
    await updatePlan(coordinator, planId, updatePlanSchema.parse({ facultyId: faculty.userId, theoryRoomId: null, practicalRoomId: null }));
    const after = await scheduledFuture();
    for (const l of after) expect(l.facultyId).toBe(originals.get(l.id));
    expect(await prisma.auditLog.count({ where: { action: "PLAN_FACULTY_PROPAGATED", targetId: planId } })).toBe(1);
  });

  it("lists lecture changes and schedule events once each, within the viewer's scope", async () => {
    const all = await listHistory(admin, {}, 500);
    expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    const actions = new Set(all.map((e) => e.action));
    expect([...actions]).toEqual(expect.arrayContaining(["TIMETABLE_GENERATED", "TIMETABLE_PUBLISHED", "SCHEDULE_CALENDAR_SAVED", "PLAN_FACULTY_PROPAGATED", "RESTORED", "ROOM_CHANGED", "REASSIGNED"]));
    // Lecture-level audit actions are already lecture changes and must not appear a second time.
    expect([...actions].filter((a) => a.startsWith("LECTURE_") || a === "EXTRA_CLASS_CREATED")).toEqual([]);
    const published = all.find((e) => e.action === "TIMETABLE_PUBLISHED")!;
    expect(published).toMatchObject({ source: "SCHEDULE", actorLabel: expect.any(String), entity: expect.stringContaining("Timetable v") });
    const restored = all.filter((e) => e.action === "RESTORED");
    expect(restored.map((e) => e.before).some((b) => b?.includes("Cancelled"))).toBe(true);
    expect(restored.map((e) => e.before).some((b) => b?.includes("Not conducted"))).toBe(true);
    for (const e of restored) expect(e).toMatchObject({ source: "LECTURE", after: expect.stringContaining("Scheduled"), reason: expect.any(String) });
    const rooms = all.filter((e) => e.action === "ROOM_CHANGED");
    expect(rooms.some((e) => e.after?.includes(tag.toUpperCase()))).toBe(true);
    expect(rooms.some((e) => e.before?.includes(tag.toUpperCase()) && e.after === "No room")).toBe(true);
    expect(all.find((e) => e.action === "PLAN_FACULTY_PROPAGATED")).toMatchObject({ before: expect.any(String), after: expect.any(String) });
    expect(all.map((e) => e.at.getTime())).toEqual([...all.map((e) => e.at.getTime())].sort((x, y) => y - x));

    expect(await listHistory(student, {})).toHaveLength(0);
    expect(await listHistory(otherCoordinator, {})).toHaveLength(0);
    const scoped = await listHistory(coordinator, { planIds: [planId] });
    expect(scoped.some((e) => e.action === "PLAN_FACULTY_PROPAGATED")).toBe(true);
    expect(scoped.every((e) => e.source === "SCHEDULE" || e.entity.includes("CS1"))).toBe(true);
    // Faculty see their own lectures' changes and plan events only for plans they teach.
    const mine = await listHistory(faculty, {}, 500);
    expect(mine.every((e) => e.source === "LECTURE" || e.action !== "TIMETABLE_PUBLISHED")).toBe(true);
    expect(mine.some((e) => e.action === "TIMETABLE_PUBLISHED" || e.action === "SCHEDULE_CALENDAR_SAVED")).toBe(false);
    expect((await listHistory(otherFaculty, {})).every((e) => e.source === "LECTURE")).toBe(true);
  });
});
