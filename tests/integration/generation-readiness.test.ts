import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  addPlannedSessions,
  calendarSchema,
  createExtraClass,
  createPlan,
  discardDraft,
  facultyUnavailabilitySchema,
  generateDraft,
  generateRevision,
  getDraft,
  getReadiness,
  listDrafts,
  listFacultyUnavailability,
  listHistory,
  listLectures,
  planSchema,
  publishDraft,
  reassignFaculty,
  removeFacultyUnavailability,
  saveCalendar,
  saveFacultyUnavailability,
  saveSectionDates,
  setCalendarStatus,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `gr-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

describe.skipIf(!configured)("generation readiness, scopes and revisions (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let f1: Actor;
  let f2: Actor;
  let deptA: string;
  let deptB: string;
  let calendarId: string;
  let sectionA: string;
  let sectionB: string;
  let sectionOther: string;
  let s1: string;
  let s2: string;
  let planS1A: string;
  let planS2A: string;
  const start = addDays(weekStart(todayIso()), 7);
  const end = addDays(start, 27);

  const keys = (d: { entries: { plannedSessionId: string; date: string; slotId: string }[] }) => d.entries.map((e) => `${e.plannedSessionId}|${e.date}|${e.slotId}`).sort();
  const draftRows = () => prisma.timetableGeneration.findMany({ where: { calendarId, status: "DRAFT" }, orderBy: { version: "asc" } });
  const lectureRows = async (section?: string) => (await listLectures(admin, { calendarId, ...(section ? { section } : {}) })).filter((l) => l.kind === "BASELINE").map((l) => `${l.id}|${l.date}|${l.slotId}|${l.status}`).sort();
  const codes = (issues: { code: string }[]) => issues.map((i) => i.code);
  const unavailable = (over: Record<string, unknown> = {}) => facultyUnavailabilitySchema.parse({ facultyId: f1.userId, startDate: addDays(start, 7), endDate: end, reason: "Conference leave", ...over });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    const programA = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    const programB = (await prisma.program.create({ data: { departmentId: deptB, code: `${tag}-Q`, name: `${tag} Other` } })).id;
    sectionA = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    sectionB = (await prisma.section.create({ data: { programId: programA, name: "B", admissionYear: 2024 } })).id;
    sectionOther = (await prisma.section.create({ data: { programId: programB, name: "Z", admissionYear: 2024 } })).id;
    await prisma.semester.create({ data: { departmentId: deptA, number: 1, name: "Semester 1" } });
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "ACADEMIC_COORDINATOR", [deptA]);
    otherCoordinator = await makeActor("coord2", "ACADEMIC_COORDINATOR", [deptB]);
    f1 = await makeActor("f1", "FACULTY", [deptA]);
    f2 = await makeActor("f2", "FACULTY", [deptA]);
    s1 = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S1`, name: "Algorithms", credits: 4, semester: 1 }))).id;
    s2 = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S2`, name: "Databases", credits: 4, semester: 1 }))).id;
    for (const [faculty, subject, section] of [[f1, s1, sectionA], [f1, s1, sectionB], [f2, s2, sectionA], [f2, s2, sectionB]] as const) {
      await assignFaculty(admin, { facultyId: faculty.userId, subjectId: subject, sectionId: section, academicYear: YEAR });
    }
    const saved = await saveCalendar(
      coordinator,
      calendarSchema.parse({
        departmentId: deptA,
        academicYear: YEAR,
        semester: 1,
        startDate: start,
        endDate: end,
        workingDays: [1, 2, 3, 4, 5],
        lectureMinutes: 60,
        slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }, { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" }],
        weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
        holidays: [],
        sectionIds: [sectionA, sectionB],
      }),
    );
    calendarId = saved.id;
    const plan = (subjectId: string, sectionId: string, facultyId: string, n: number) =>
      createPlan(coordinator, planSchema.parse({ subjectId, sectionId, academicYear: YEAR, semester: 1, facultyId, sessions: Array.from({ length: n }, (_, i) => ({ type: "THEORY", topic: `Topic ${i + 1}` })) }));
    planS1A = (await plan(s1, sectionA, f1.userId, 6)).id;
    await plan(s1, sectionB, f1.userId, 6);
    planS2A = (await plan(s2, sectionA, f2.userId, 4)).id;
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.facultyUnavailability.deleteMany({ where: { facultyId: { in: [f1?.userId ?? "", f2?.userId ?? ""] } } });
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.academicRoom.deleteMany({ where: { code: { startsWith: tag.toUpperCase() } } });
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

  it("explains what is ready, what is missing and what the dry run expects, for schedulers only", async () => {
    const readiness = await getReadiness(coordinator, { calendarId });
    expect(readiness).toMatchObject({ ready: true, status: "ACTIVE", blockers: [], totals: { assignedSubjects: 4, plans: 3, required: 16, scheduled: 0, remaining: 16, expectedPlaced: 16, expectedUnscheduled: 0 } });
    expect(readiness.warnings.map((w) => w.code)).toEqual(["PLAN_MISSING"]); // Databases is assigned to section B but has no plan
    expect(readiness.warnings[0].message).toMatch(new RegExp(`${tag}-S2.*no lecture plan`, "i"));
    const row = readiness.sections.find((s) => s.sectionId === sectionA)!;
    expect(row).toMatchObject({ weeklyMode: "INHERIT", plans: 2, remaining: 10, expectedPlaced: 10, expectedUnscheduled: 0, estimatedShortfall: 0 });
    expect(row.instances.total).toBe(40);
    expect(readiness.plans.find((p) => p.planId === planS1A)).toMatchObject({ required: { theory: 6, practical: 0 }, remaining: { theory: 6, practical: 0 }, expectedPlaced: 6 });

    const onlyA = await getReadiness(coordinator, { calendarId, sectionIds: [sectionA] });
    expect(onlyA.totals).toMatchObject({ plans: 2, remaining: 10 });
    expect(onlyA.scope.sectionIds).toEqual([sectionA]);
    await expect(getReadiness(coordinator, { calendarId, sectionIds: [sectionOther] })).rejects.toMatchObject({ status: 400 });
    await expect(getReadiness(f1, { calendarId })).rejects.toMatchObject({ status: 403 });
    await expect(getReadiness(otherCoordinator, { calendarId })).rejects.toMatchObject({ status: 403 });
    expect(await prisma.timetableGeneration.count({ where: { calendarId } })).toBe(0); // a dry run saves nothing
  });

  it("blocks generation for incomplete setup, only for the scope it affects", async () => {
    // A plan whose faculty is no longer assigned.
    await prisma.facultySubjectAssignment.deleteMany({ where: { facultyId: f2.userId, subjectId: s2, sectionId: sectionA } });
    const unassigned = await getReadiness(coordinator, { calendarId });
    expect(unassigned.ready).toBe(false);
    expect(codes(unassigned.blockers)).toEqual(["FACULTY_NOT_ASSIGNED"]);
    await expect(generateDraft(coordinator, { calendarId })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Generation is blocked.*no longer assigned/), details: { blockers: [expect.objectContaining({ code: "FACULTY_NOT_ASSIGNED" })] } });
    expect((await getReadiness(coordinator, { calendarId, sectionIds: [sectionB] })).ready).toBe(true); // section B does not depend on it
    await assignFaculty(admin, { facultyId: f2.userId, subjectId: s2, sectionId: sectionA, academicYear: YEAR });

    // An inactive room.
    const room = await prisma.academicRoom.create({ data: { code: `${tag.toUpperCase()}-R1`, name: "Closed", kind: "CLASSROOM", departmentId: deptA, isActive: false } });
    await prisma.subjectLecturePlan.update({ where: { id: planS2A }, data: { theoryRoomId: room.id } });
    expect(codes((await getReadiness(coordinator, { calendarId })).blockers)).toEqual(["ROOM_UNAVAILABLE"]);
    await prisma.subjectLecturePlan.update({ where: { id: planS2A }, data: { theoryRoomId: null } });

    // A draft calendar.
    await setCalendarStatus(coordinator, calendarId, "DRAFT");
    expect(codes((await getReadiness(coordinator, { calendarId })).blockers)).toEqual(["CALENDAR_DRAFT"]);
    await expect(generateDraft(coordinator, { calendarId })).rejects.toMatchObject({ status: 409 });
    await setCalendarStatus(coordinator, calendarId, "ACTIVE");

    // A section whose own dates contain no lecture day.
    const saturday = addDays(start, 5);
    await saveSectionDates(coordinator, calendarId, { sectionIds: [sectionB], startDate: saturday, endDate: addDays(saturday, 1), acknowledgeImpact: false });
    const noSlots = await getReadiness(coordinator, { calendarId, sectionIds: [sectionB] });
    expect(codes(noSlots.blockers)).toContain("SECTION_NO_SLOTS");
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionB] })).rejects.toMatchObject({ status: 409 });
    await saveSectionDates(coordinator, calendarId, { sectionIds: [sectionB], startDate: null, endDate: null, acknowledgeImpact: false });
    expect((await getReadiness(coordinator, { calendarId })).ready).toBe(true);
  });

  it("generates one section without touching another section's draft, and only replaces a draft of the same scope", async () => {
    const forA = await generateDraft(coordinator, { calendarId, sectionIds: [sectionA] });
    expect(forA).toMatchObject({ sectionIds: [sectionA], basedOnId: null, mode: "GENERATE" });
    expect(forA.entries).toHaveLength(10);
    expect(new Set(forA.entries.map((e) => e.sectionId))).toEqual(new Set([sectionA]));
    expect((await draftRows())[0].sectionId).toBe(sectionA);

    const forB = await generateDraft(coordinator, { calendarId, sectionIds: [sectionB] });
    expect(forB.entries).toHaveLength(6);
    expect(forB.version).toBe(forA.version + 1); // one version counter per calendar
    expect(await draftRows()).toHaveLength(2);
    expect((await getDraft(coordinator, calendarId, sectionA))?.id).toBe(forA.id);
    expect((await getDraft(coordinator, calendarId, sectionB))?.id).toBe(forB.id);
    expect((await getDraft(coordinator, calendarId))?.id).toBe(forB.id); // newest, as before
    expect((await listDrafts(coordinator, calendarId)).map((d) => d.sectionIds)).toEqual([[sectionB], [sectionA]]);

    const again = await generateDraft(coordinator, { calendarId, sectionIds: [sectionA] });
    expect(again.id).not.toBe(forA.id);
    expect(keys(again)).toEqual(keys(forA)); // identical inputs, identical result
    const rows = await draftRows();
    expect(rows.map((r) => r.id).sort()).toEqual([forB.id, again.id].sort());

    // Overlapping scopes must not coexist.
    await expect(generateDraft(coordinator, { calendarId })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/already covers/) });
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionA, sectionB] })).rejects.toMatchObject({ status: 409 });
    expect(await draftRows()).toHaveLength(2);
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionOther] })).rejects.toMatchObject({ status: 400 });
    await expect(generateDraft(otherCoordinator, { calendarId, sectionIds: [sectionA] })).rejects.toMatchObject({ status: 403 });

    await discardDraft(coordinator, again.id);
    await discardDraft(coordinator, forB.id);
    expect(await draftRows()).toHaveLength(0);
  });

  it("keeps whole-department generation and old drafts working", async () => {
    // A draft made before sections were a scope: no section id, no scope in its params.
    const calendar = await prisma.semesterCalendar.findUniqueOrThrow({ where: { id: calendarId } });
    const legacy = await prisma.timetableGeneration.create({ data: { calendarId, version: 90, status: "DRAFT", params: { planIds: null, fromDate: null }, report: {}, createdById: coordinator.userId } });
    expect(calendar.status).toBe("ACTIVE");
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionA] })).rejects.toMatchObject({ status: 409 }); // the legacy draft covers everything
    const whole = await generateDraft(coordinator, { calendarId });
    expect(whole.sectionIds).toBeNull();
    expect(whole.version).toBeGreaterThan(0);
    expect(await prisma.timetableGeneration.findUnique({ where: { id: legacy.id } })).toBeNull();
    expect(whole.entries).toHaveLength(16);
    expect((await draftRows()).map((r) => r.sectionId)).toEqual([null]);
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionB] })).rejects.toMatchObject({ status: 409 });
    await discardDraft(coordinator, whole.id);
  });

  it("treats faculty unavailability like any booking and keeps it scoped", async () => {
    await expect(saveFacultyUnavailability(f1, unavailable())).rejects.toMatchObject({ status: 403 });
    await expect(saveFacultyUnavailability(otherCoordinator, unavailable())).rejects.toMatchObject({ status: 403 });
    await expect(saveFacultyUnavailability(coordinator, unavailable({ facultyId: sectionA }))).rejects.toMatchObject({ status: 400 });
    expect(() => unavailable({ endDate: addDays(start, 1), startDate: addDays(start, 2) })).toThrow();
    expect(() => unavailable({ start: "09:00" })).toThrow();

    const saved = await saveFacultyUnavailability(coordinator, unavailable());
    expect(saved.record).toMatchObject({ facultyId: f1.userId, startDate: addDays(start, 7), endDate: end, weekday: null, start: null, end: null });
    expect(saved.affected).toEqual([]);
    expect(await prisma.auditLog.count({ where: { action: "SCHEDULE_FACULTY_UNAVAILABILITY_SAVED", targetId: saved.record.id } })).toBe(1);
    expect((await listFacultyUnavailability(coordinator, {})).map((r) => r.id)).toContain(saved.record.id);
    expect(await listFacultyUnavailability(otherCoordinator, {})).toHaveLength(0);
    expect((await listFacultyUnavailability(f1, {})).map((r) => r.id)).toEqual([saved.record.id]);
    expect(await listFacultyUnavailability(f2, {})).toHaveLength(0);

    // Slot checks use the same path: an extra class for the unavailable faculty is refused.
    const extra = { subjectId: s1, sectionId: sectionA, academicYear: YEAR, type: "THEORY" as const, topic: "Revision", facultyId: f1.userId, slotId: (await prisma.academicTimeSlot.findFirstOrThrow({ where: { calendarId, number: 1 } })).id, reason: "Revision before exam" };
    await expect(createExtraClass(coordinator, { ...extra, date: addDays(start, 8) })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Faculty is already booked/) });
    await expect(createExtraClass(coordinator, { ...extra, date: addDays(start, 1), facultyId: f1.userId })).resolves.toMatchObject({ kind: "EXTRA" });
    await prisma.lectureSession.deleteMany({ where: { calendarId, kind: "EXTRA" } });

    // A weekday-and-time limited period only blocks that window.
    const monday = await saveFacultyUnavailability(coordinator, unavailable({ startDate: start, endDate: end, weekday: 1, start: "09:00", end: "10:00", reason: "Weekly clinic" }));
    expect(monday.record).toMatchObject({ weekday: 1, start: "09:00", end: "10:00" });
    await expect(createExtraClass(coordinator, { ...extra, date: start })).rejects.toMatchObject({ status: 409 });
    await removeFacultyUnavailability(coordinator, monday.record.id);
    expect(await prisma.auditLog.count({ where: { action: "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED", targetId: monday.record.id } })).toBe(1);
    await expect(removeFacultyUnavailability(otherCoordinator, saved.record.id)).rejects.toMatchObject({ status: 403 });
  });

  it("treats a shortfall as a warning, matches generation exactly and never drops a session silently", async () => {
    // Faculty 1 (two sections, twelve sessions) is only available in the first week: ten slots.
    const readiness = await getReadiness(coordinator, { calendarId });
    expect(readiness.ready).toBe(true);
    expect(codes(readiness.warnings)).toContain("CAPACITY_SHORTFALL");
    expect(readiness.totals.expectedPlaced + readiness.totals.expectedUnscheduled).toBe(readiness.totals.remaining);
    expect(readiness.totals.expectedUnscheduled).toBeGreaterThanOrEqual(2);
    expect(readiness.unscheduled.length).toBe(readiness.totals.expectedUnscheduled);
    for (const u of readiness.unscheduled) {
      expect(u.cause).toBeTruthy();
      expect(u.detail).toBeTruthy();
    }
    expect(readiness.unscheduled.some((u) => u.cause === "FACULTY_BUSY")).toBe(true);

    const draft = await generateDraft(coordinator, { calendarId });
    expect(draft.report.totals.unscheduled).toBe(readiness.totals.expectedUnscheduled);
    expect(draft.entries).toHaveLength(readiness.totals.expectedPlaced);
    const expected = await Promise.all(readiness.unscheduled.map(async (u) => (await prisma.plannedLectureSession.findFirstOrThrow({ where: { planId: u.planId, sequence: u.sequence } })).id));
    expect(draft.report.unscheduled.map((u) => u.plannedSessionId).sort()).toEqual(expected.sort());
    expect(draft.report.unscheduled.every((u) => !!u.cause && !!u.detail)).toBe(true);
    await discardDraft(coordinator, draft.id);

    // With nothing placeable in the scope the draft would be empty, so that is a blocker, not a shortfall.
    await saveFacultyUnavailability(coordinator, unavailable({ startDate: start }));
    const none = await getReadiness(coordinator, { calendarId, sectionIds: [sectionB] });
    expect(none.ready).toBe(false);
    expect(codes(none.blockers)).toEqual(["NOTHING_SCHEDULABLE"]);
    await expect(generateDraft(coordinator, { calendarId, sectionIds: [sectionB] })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/none of the 6 remaining/) });
    const rows = await prisma.facultyUnavailability.findMany({ where: { facultyId: f1.userId } });
    for (const r of rows) await removeFacultyUnavailability(coordinator, r.id);
    expect((await getReadiness(coordinator, { calendarId })).totals.expectedUnscheduled).toBe(0);
  });

  it("applies preferences only when asked, deterministically, and warns about durations without changing the schedule", async () => {
    const plain = await generateDraft(coordinator, { calendarId });
    expect(plain.report.soft).toBeUndefined();
    await discardDraft(coordinator, plain.id);

    const soft = await generateDraft(coordinator, { calendarId, softPreferences: true });
    expect(soft.report.soft).toMatchObject({ applied: { maxSameSubjectPerDay: 1 }, relaxed: false });
    expect(soft.report.unscheduled).toEqual([]);
    expect(soft.report.conflicts).toEqual([]);
    const again = await (async () => { await discardDraft(coordinator, soft.id); return generateDraft(coordinator, { calendarId, softPreferences: true }); })();
    expect(keys(again)).toEqual(keys(soft));
    const forecast = await getReadiness(coordinator, { calendarId, softPreferences: true });
    expect(forecast.soft).toMatchObject({ relaxed: false });
    expect(forecast.totals.expectedPlaced).toBe(again.entries.length);
    await discardDraft(coordinator, again.id);

    // Planned minutes longer than any slot are reported, and do not change what is scheduled.
    const before = await generateDraft(coordinator, { calendarId });
    await discardDraft(coordinator, before.id);
    await prisma.plannedLectureSession.updateMany({ where: { planId: planS2A }, data: { durationMinutes: 90 } });
    const warned = await getReadiness(coordinator, { calendarId });
    expect(codes(warned.warnings)).toContain("DURATION_EXCEEDS_SLOT");
    expect(warned.ready).toBe(true);
    const after = await generateDraft(coordinator, { calendarId });
    expect(keys(after)).toEqual(keys(before));
    await discardDraft(coordinator, after.id);
  });

  it("publishes one section's draft without disturbing the other section, and revises with new sessions only", async () => {
    const forA = await generateDraft(coordinator, { calendarId, sectionIds: [sectionA] });
    const forB = await generateDraft(coordinator, { calendarId, sectionIds: [sectionB] });
    expect((await publishDraft(coordinator, forA.id)).published).toBe(10);
    expect(await lectureRows(sectionB)).toEqual([]);
    expect((await getDraft(coordinator, calendarId, sectionB))?.id).toBe(forB.id); // untouched by A's publication
    expect(await lectureRows(sectionA)).toHaveLength(10);

    // Regenerating B replaces only B's draft and never removes published lectures.
    const published = await lectureRows();
    const forB2 = await generateDraft(coordinator, { calendarId, sectionIds: [sectionB] });
    expect(forB2.id).not.toBe(forB.id);
    expect(await lectureRows()).toEqual(published);
    expect((await publishDraft(coordinator, forB2.id)).published).toBe(6);

    // A new required session appears in section A: a NEW_ONLY revision schedules just that one.
    const base = await prisma.timetableGeneration.findFirstOrThrow({ where: { calendarId, status: "PUBLISHED", sectionId: sectionA } });
    await expect(generateRevision(coordinator, { basedOnId: base.id, mode: "NEW_ONLY" })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Nothing to revise/) });
    await addPlannedSessions(coordinator, planS1A, [{ type: "THEORY", topic: "Late addition" }]);
    const snapshot = await lectureRows();
    await expect(generateRevision(otherCoordinator, { basedOnId: base.id, mode: "NEW_ONLY" })).rejects.toMatchObject({ status: 403 });
    const revision = await generateRevision(coordinator, { basedOnId: base.id, mode: "NEW_ONLY" });
    expect(revision).toMatchObject({ basedOnId: base.id, mode: "NEW_ONLY", sectionIds: [sectionA] });
    expect(revision.entries).toHaveLength(1);
    expect(revision.entries[0].topic).toBe("Late addition");
    expect(await lectureRows()).toEqual(snapshot); // published lectures are exactly as they were
    expect((await prisma.timetableGeneration.findUniqueOrThrow({ where: { id: base.id } })).status).toBe("PUBLISHED");
    await expect(generateRevision(coordinator, { basedOnId: revision.id, mode: "NEW_ONLY" })).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Only a published/) });
    await expect(generateRevision(coordinator, { basedOnId: randomUUID(), mode: "NEW_ONLY" })).rejects.toMatchObject({ status: 404 });

    expect((await publishDraft(coordinator, revision.id)).published).toBe(1);
    expect(await lectureRows(sectionA)).toHaveLength(11);
    expect(await prisma.auditLog.count({ where: { action: "TIMETABLE_REVISION_CREATED", targetId: revision.id } })).toBe(1);
    expect((await listHistory(coordinator, {}, 300)).some((e) => e.action === "TIMETABLE_REVISION_CREATED")).toBe(true);
  });

  it("applies unavailability to published schedules too: reassignment to an unavailable faculty is refused and affected lectures are reported", async () => {
    await assignFaculty(admin, { facultyId: f1.userId, subjectId: s2, sectionId: sectionA, academicYear: YEAR });
    const own = (await listLectures(admin, { calendarId, section: sectionA })).find((l) => l.facultyId === f2.userId && l.kind === "BASELINE")!;
    const cover = await saveFacultyUnavailability(coordinator, unavailable({ facultyId: f1.userId, startDate: own.date, endDate: own.date, reason: "Exam duty" }));
    expect(cover.affected.map((a) => a.id)).not.toContain(own.id); // the lecture is f2's
    await expect(reassignFaculty(coordinator, own.id, { facultyId: f1.userId, reason: "Cover" })).rejects.toMatchObject({ status: 409 });
    await removeFacultyUnavailability(coordinator, cover.record.id);

    // A new period over a faculty member's existing lectures reports them and leaves them alone.
    const mine = (await listLectures(admin, { calendarId, section: sectionA })).find((l) => l.facultyId === f1.userId && l.kind === "BASELINE")!;
    const impact = await saveFacultyUnavailability(coordinator, unavailable({ facultyId: f1.userId, startDate: mine.date, endDate: mine.date, reason: "Sick leave" }));
    expect(impact.affected.map((a) => a.id)).toContain(mine.id);
    expect((await listLectures(admin, { calendarId })).find((l) => l.id === mine.id)).toMatchObject({ status: "SCHEDULED", date: mine.date, facultyId: f1.userId });
  });
});
