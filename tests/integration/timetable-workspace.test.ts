import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  calendarSchema,
  cancelLecture,
  draftRemoveSchema,
  requiredClassSchema,
  createPlan,
  generateDraft,
  getOverview,
  getSectionTeaching,
  listLectures,
  markNotConducted,
  moveDraftEntry,
  placeRequiredClass,
  planSchema,
  previewPublish,
  publishDraft,
  removeDraftEntry,
  restoreLecture,
  saveCalendar,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";
import { createVersion, createVersionSchema, publishVersion, saveTeachingPlan, saveTeachingPlanSchema } from "@/modules/subjects";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `tw-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

const tree = saveTeachingPlanSchema.parse({
  tree: {
    modules: [
      {
        title: "Module 1",
        topics: [
          { name: "Basics", type: "THEORY", subtopics: [1, 2, 3].map((n) => ({ name: `Basic ${n}`, plannedLecture: n, type: "THEORY" })) },
        ],
      },
    ],
  },
}).tree;

describe.skipIf(!configured)("timetable workspace services (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let faculty: Actor;
  let otherCoordinator: Actor;
  let deptA: string;
  let deptB: string;
  let sectionId: string;
  let structuredSubject: string;
  let flatSubject: string;
  let structuredPlan: string;
  let flatPlan: string;
  let calendarId: string;
  let slot1: string;
  let slot2: string;
  const start = addDays(weekStart(todayIso()), 7);

  const required = async (subject: string) => (await getOverview(coordinator, { subject })).subjects[0].progress.total;
  const live = async (planId: string) => (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.planId === planId && l.status !== "CANCELLED").sort((a, b) => a.sequence! - b.sequence!);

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
    structuredSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S1`, name: "Structured", credits: 4, semester: 1 }))).id;
    flatSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-F1`, name: "Flat", credits: 4, semester: 1 }))).id;
    const student = await prisma.user.create({ data: { id: randomUUID(), name: "Student", email: email("s1"), emailVerified: true } });
    await allocateSubjects(admin, { subjectIds: [structuredSubject, flatSubject], semester: 1, academicYear: YEAR, studentIds: [student.id] }).catch(() => undefined);
    for (const subjectId of [structuredSubject, flatSubject]) await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId, academicYear: YEAR });
    const saved = await saveCalendar(
      coordinator,
      calendarSchema.parse({
        departmentId: deptA,
        academicYear: YEAR,
        semester: 1,
        startDate: start,
        endDate: addDays(start, 27),
        workingDays: [1, 2, 3, 4, 5],
        lectureMinutes: 60,
        slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }, { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" }],
        weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
        holidays: [],
      }),
    );
    calendarId = saved.id;
    slot1 = saved.slots.find((s) => s.number === 1)!.id;
    slot2 = saved.slots.find((s) => s.number === 2)!.id;
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.teachingProgressRecord.deleteMany({ where: { plan: { subject: dept } } });
    await prisma.lectureSession.deleteMany({ where: { subject: dept } });
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.facultySubjectAssignment.deleteMany({ where: { subject: dept } });
    await prisma.subjectAllocation.deleteMany({ where: { subject: dept } });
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

  it("adds a required lecture to a structured plan and places it in one transaction, keeping the plan consistent", async () => {
    const version = await createVersion(admin, structuredSubject, createVersionSchema.parse({}));
    await saveTeachingPlan(coordinator, version.id, saveTeachingPlanSchema.parse({ tree }));
    await publishVersion(coordinator, version.id, { changeSummary: "First release" });
    structuredPlan = (await createPlan(coordinator, planSchema.parse({ subjectId: structuredSubject, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, versionId: version.id }))).id;
    const first = await generateDraft(coordinator, { calendarId });
    await publishDraft(coordinator, first.id);
    expect(await live(structuredPlan)).toHaveLength(3);

    const topicId = (await getSectionTeaching(coordinator, structuredPlan)).topics[0].id;
    const day = addDays(start, 21);
    const newRequired = (over: Record<string, unknown>) => requiredClassSchema.parse({ mode: "NEW", planId: structuredPlan, type: "THEORY", facultyId: faculty.userId, date: day, slotId: slot1, reason: "Extra revision lecture", structure: { topicId, subtopic: { name: "Basics revision" } }, ...over });
    const input = newRequired({});

    // A structured plan must say what the lecture covers; a failed placement leaves no trace in the plan.
    await expect(placeRequiredClass(coordinator, newRequired({ structure: undefined }))).rejects.toMatchObject({ status: 400 });
    await expect(placeRequiredClass(coordinator, newRequired({ date: addDays(todayIso(), -1) }))).rejects.toMatchObject({ status: 400 });
    expect((await required(structuredSubject)).required).toBe(3);
    expect(await prisma.sectionPlanSubtopic.count({ where: { planId: structuredPlan, name: "Basics revision" } })).toBe(0);

    const placed = await placeRequiredClass(coordinator, input);
    expect(placed).toMatchObject({ kind: "BASELINE", sequence: 4, status: "SCHEDULED", date: day });
    expect((await required(structuredSubject)).required).toBe(4);
    const teaching = await getSectionTeaching(coordinator, structuredPlan);
    expect(teaching.reconciliation.ok).toBe(true);
    expect(teaching.totals.lectures).toBe(4);
    expect(teaching.lectures.at(-1)?.subtopicIds).toHaveLength(1);

    // A brand-new topic works too, and a lecture can be inserted into a gap without breaking topic order.
    const gap = (await live(structuredPlan))[1];
    await cancelLecture(coordinator, gap.id, { reason: "Hall unavailable", resolution: "LEAVE" });
    const inserted = await placeRequiredClass(coordinator, newRequired({ date: gap.date, slotId: gap.slotId, structure: { newTopic: { name: "Added topic" }, subtopic: { name: "Added subtopic" } } }));
    expect(inserted.sequence).toBe(2);
    const order = (await live(structuredPlan)).map((l) => `${l.date}|${String(l.startMinutes).padStart(5, "0")}`);
    expect(order).toEqual([...order].sort());
    expect((await getSectionTeaching(coordinator, structuredPlan)).reconciliation.ok).toBe(true);
    await expect(placeRequiredClass(otherCoordinator, input)).rejects.toMatchObject({ status: 403 });
  });

  it("edits a draft safely, reports removed sessions and publishes only with acknowledgement", async () => {
    flatPlan = (await createPlan(coordinator, planSchema.parse({ subjectId: flatSubject, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, sessions: [1, 2, 3, 4].map((n) => ({ type: "THEORY", topic: `Flat ${n}` })) }))).id;
    const draft = await generateDraft(coordinator, { calendarId, planIds: [flatPlan] });
    const entries = [...draft.entries].sort((a, b) => a.sequence - b.sequence);
    expect(entries).toHaveLength(4);
    const [e1, e2, e3, e4] = entries;

    await expect(moveDraftEntry(faculty, draft.id, e4.plannedSessionId, { date: addDays(start, 22), slotId: slot2 })).rejects.toMatchObject({ status: 403 });
    await expect(moveDraftEntry(otherCoordinator, draft.id, e4.plannedSessionId, { date: addDays(start, 22), slotId: slot2 })).rejects.toMatchObject({ status: 403 });
    // Clashes with another entry of the draft, and breaks topic order.
    await expect(moveDraftEntry(coordinator, draft.id, e4.plannedSessionId, { date: e3.date, slotId: e3.slotId })).rejects.toMatchObject({ status: 409 });
    await expect(moveDraftEntry(coordinator, draft.id, e1.plannedSessionId, { date: addDays(start, 22), slotId: slot2 })).rejects.toMatchObject({ status: 409 });
    await expect(moveDraftEntry(coordinator, draft.id, e4.plannedSessionId, { date: addDays(todayIso(), -1), slotId: slot2 })).rejects.toMatchObject({ status: 400 });

    const moved = await moveDraftEntry(coordinator, draft.id, e4.plannedSessionId, { date: addDays(start, 22), slotId: slot2 });
    expect(moved.entries.find((e) => e.plannedSessionId === e4.plannedSessionId)).toMatchObject({ date: addDays(start, 22), slotId: slot2 });

    expect(draftRemoveSchema.safeParse({ reason: "" }).success).toBe(false);
    const removed = await removeDraftEntry(coordinator, draft.id, e2.plannedSessionId, { reason: "Guest lecture planned" });
    expect(removed.entries).toHaveLength(3);
    expect(removed.report.totals).toMatchObject({ scheduled: 3, unscheduled: 1 });
    expect(removed.report.unscheduled.find((u) => u.plannedSessionId === e2.plannedSessionId)).toMatchObject({ reason: "REMOVED_FROM_DRAFT", detail: "Guest lecture planned" });
    expect(await prisma.lectureSession.count({ where: { plannedSession: { planId: flatPlan } } })).toBe(0);

    const preview = await previewPublish(coordinator, draft.id);
    expect(preview).toMatchObject({ lectures: 3, canPublish: true, requiresAcknowledgement: true, conflicts: [] });
    expect(preview.unscheduled.map((u) => u.plannedSessionId)).toContain(e2.plannedSessionId);

    await expect(publishDraft(coordinator, draft.id)).rejects.toMatchObject({ status: 400 });
    await expect(publishDraft(faculty, draft.id, { acknowledgeUnscheduled: true })).rejects.toMatchObject({ status: 403 });
    expect((await publishDraft(coordinator, draft.id, { acknowledgeUnscheduled: true })).published).toBe(3);
    expect(await prisma.lectureChange.count({ where: { session: { plan: { id: flatPlan } }, action: "CREATED" } })).toBe(3);
    expect(await prisma.auditLog.count({ where: { action: "TIMETABLE_DRAFT_EDITED", targetId: draft.id } })).toBe(2);

    // The removed session is still required demand and can be placed into the slot it left free.
    const placed = await placeRequiredClass(coordinator, { mode: "EXISTING", plannedSessionId: e2.plannedSessionId, facultyId: faculty.userId, date: e2.date, slotId: e2.slotId });
    expect(placed.plannedSessionId).toBe(e2.plannedSessionId);
    expect((await required(flatSubject)).scheduled).toBe(4);
  });

  it("lets a faculty member put their own not-conducted class back in place, but not move it", async () => {
    const [target] = (await live(flatPlan)).filter((l) => l.date >= todayIso());
    await markNotConducted(faculty, target.id, { reason: "Marked by mistake" });
    await expect(restoreLecture(faculty, target.id, { reason: "Move it", date: addDays(target.date, 1), slotId: slot1 })).rejects.toMatchObject({ status: 403 });
    const back = await restoreLecture(faculty, target.id, { reason: "It was held" });
    expect(back).toMatchObject({ status: "SCHEDULED", date: target.date, slotId: target.slotId });
    await cancelLecture(coordinator, target.id, { reason: "Hall unavailable", resolution: "LEAVE" });
    await expect(restoreLecture(faculty, target.id, { reason: "Faculty cannot restore cancelled" })).rejects.toMatchObject({ status: 403 });
    expect((await restoreLecture(coordinator, target.id, { reason: "Hall is back" })).status).toBe("SCHEDULED");
  });
});
