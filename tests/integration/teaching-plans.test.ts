import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { allocateSubjects, createSubject, subjectSchema } from "@/modules/academics";
import { assignFaculty } from "@/modules/attendance";
import {
  addPlannedSessions,
  addSectionSubtopic,
  addSectionTopic,
  calendarSchema,
  completeLecture,
  createExtraClass,
  createPlan,
  deletePlan,
  generateDraft,
  getOverview,
  getSectionTeaching,
  getTeachingDashboard,
  listLectures,
  planSchema,
  publishDraft,
  removeSectionSubtopic,
  saveCalendar,
  sectionSubtopicPatchSchema,
  sectionSubtopicSchema,
  sectionTopicSchema,
  updateSectionSubtopic,
  voidProgressRecord,
} from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";
import { createVersion, getTeachingPlan, previewDraftDeletion, publishVersion, saveTeachingPlan, updateVersion, saveTeachingPlanSchema, createVersionSchema, versionContentSchema } from "@/modules/subjects";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `tp-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

// Lectures: 1 = a,b (T1) · 2 = c (T1) + d (T2) · 3 = e,f (T2) · 4 = g (T3) · 5-6 practical.
const sub = (name: string, plannedLecture: number, type: "THEORY" | "PRACTICAL" = "THEORY", extra: Record<string, unknown> = {}) => ({ name, plannedLecture, type, ...extra });
const tree = saveTeachingPlanSchema.parse({
  tree: {
    modules: [
      {
        title: "Module 1",
        topics: [
          { name: "Introduction to DBMS", type: "THEORY", subtopics: [sub("What is DBMS?", 1), sub("File system vs DBMS", 1), sub("Advantages of DBMS", 2)] },
          { name: "Database Architecture", type: "THEORY", subtopics: [sub("Three schema architecture", 2), sub("Data independence", 3), sub("Database languages", 3, "THEORY", { expectedSessions: 2 })] },
        ],
      },
      { title: "Module 2", topics: [{ name: "Relational model", type: "THEORY", subtopics: [sub("Keys", 4)] }, { name: "SQL Lab", type: "PRACTICAL", subtopics: [sub("DDL", 5, "PRACTICAL"), sub("DML", 6, "PRACTICAL")] }] },
    ],
  },
}).tree;

describe.skipIf(!configured)("subject teaching plans (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let faculty: Actor;
  let otherFaculty: Actor;
  let deptA: string;
  let deptB: string;
  let sectionId: string;
  let subjectId: string;
  let versionId: string;
  let planId: string;
  let calendarId: string;
  const start = addDays(weekStart(todayIso()), 7);

  const sid = async (name: string) => (await prisma.sectionPlanSubtopic.findFirstOrThrow({ where: { planId, name, archivedAt: null } })).id;
  const lectures = async () => (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.status !== "CANCELLED").sort((a, b) => a.sequence! - b.sequence!);
  const done = (l: { id: string }, extra: Record<string, unknown> = {}, who: Actor = faculty) => completeLecture(who, l.id, { actualDate: todayIso(), ...extra });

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
    const student = await createStudent(admin, createStudentSchema.parse({ name: "Student 1", email: email("s1"), admissionNumber: `${tag}-A1`, institutionalId: `${tag}-I1`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId: deptA, sectionId, semester: 1 }));
    subjectId = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-DB`, name: "DBMS", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [subjectId], semester: 1, academicYear: YEAR, studentIds: [student.id] });
    await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId, academicYear: YEAR });
    await assignFaculty(admin, { facultyId: otherFaculty.userId, subjectId, sectionId, academicYear: YEAR });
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

  it("saves a Module → Topic → Subtopic draft, derives one flat lecture row per distinct planned lecture and publishes an immutable version", async () => {
    const draft = await createVersion(admin, subjectId, createVersionSchema.parse({}));
    versionId = draft.id;
    await expect(saveTeachingPlan(faculty, versionId, saveTeachingPlanSchema.parse({ tree }))).rejects.toMatchObject({ status: 403 });
    await expect(saveTeachingPlan(otherCoordinator, versionId, saveTeachingPlanSchema.parse({ tree }))).rejects.toMatchObject({ status: 403 });
    const saved = await saveTeachingPlan(coordinator, versionId, saveTeachingPlanSchema.parse({ tree }));
    expect(saved.totals).toMatchObject({ modules: 2, topics: 3 + 1, subtopics: 9, lectures: 6, theoryLectures: 4, practicalLectures: 2 });
    const flat = await prisma.lecturePlanVersionTopic.findMany({ where: { versionId }, orderBy: { sequence: "asc" } });
    expect(flat).toHaveLength(6);
    expect(flat.filter((f) => f.type === "PRACTICAL")).toHaveLength(2);
    // A flat editor must not be able to desynchronise the lecture rows from the subtopics.
    await expect(updateVersion(coordinator, versionId, versionContentSchema.parse({ title: "Flat edit", topics: [{ type: "THEORY", topic: "Only" }] }))).rejects.toMatchObject({ status: 409 });
    // Assigning one subtopic twice is rejected outright.
    expect(saveTeachingPlanSchema.safeParse({ tree: { modules: [{ title: "M", topics: [{ name: "T", type: "THEORY", subtopics: [sub("x", 1), sub("x", 2)] }] }] } }).success).toBe(false);

    await publishVersion(coordinator, versionId, { changeSummary: "First release" });
    await expect(saveTeachingPlan(coordinator, versionId, saveTeachingPlanSchema.parse({ tree }))).rejects.toMatchObject({ status: 409 });
    expect((await getTeachingPlan(coordinator, versionId)).tree.modules).toHaveLength(2);
  });

  it("snapshots the published plan per section, keeping each subtopic's planned lecture", async () => {
    const input = planSchema.parse({ subjectId, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, versionId });
    planId = (await createPlan(coordinator, input)).id;
    const view = await getSectionTeaching(coordinator, planId);
    expect(view.structured).toBe(true);
    expect(view.totals).toMatchObject({ modules: 2, topics: 4, subtopics: 9, lectures: 6, completed: 0 });
    expect(view.sourceVersion).toBe(1);
    expect(view.reconciliation.ok).toBe(true);
    const byLecture = view.lectures.map((l) => l.subtopicIds.length);
    expect(byLecture).toEqual([2, 2, 2, 1, 1, 1]); // one lecture holds subtopics of two topics; a topic spans lectures
    const intro = view.topics.find((t) => t.name === "Introduction to DBMS")!;
    expect(new Set(intro.subtopics.map((x) => x.plannedLecture))).toEqual(new Set([1, 2]));
    await expect(addPlannedSessions(coordinator, planId, [{ type: "THEORY", topic: "Loose" }])).rejects.toMatchObject({ status: 409 });
    expect(await prisma.auditLog.count({ where: { action: "TEACHING_PLAN_SNAPSHOT_CREATED", targetId: planId } })).toBe(1);
    await expect(getSectionTeaching(otherCoordinator, planId)).rejects.toMatchObject({ status: 403 });
  });

  it("refuses to generate when the plan and lecture demand disagree, then generates a draft that is never auto-published", async () => {
    const victim = await prisma.plannedLectureSession.findFirstOrThrow({ where: { planId, type: "PRACTICAL" } });
    await prisma.plannedLectureSession.update({ where: { id: victim.id }, data: { type: "THEORY" } });
    await expect(generateDraft(coordinator, { calendarId })).rejects.toMatchObject({ status: 409 });
    await prisma.plannedLectureSession.update({ where: { id: victim.id }, data: { type: "PRACTICAL" } });

    const draft = await generateDraft(coordinator, { calendarId });
    expect(draft.entries).toHaveLength(6);
    expect(await prisma.lectureSession.count({ where: { calendarId } })).toBe(0);
    await publishDraft(coordinator, draft.id);
    expect(await lectures()).toHaveLength(6);
  });

  it("marks only the chosen subtopics, allows teaching a future subtopic early and keeps planned and actual lectures apart", async () => {
    const [l1, l2, l3] = await lectures();
    const [what, fs, advantages, three, , , , ddl] = await Promise.all(["What is DBMS?", "File system vs DBMS", "Advantages of DBMS", "Three schema architecture", "Data independence", "Database languages", "Keys", "DDL"].map(sid));
    expect(ddl).toBeDefined();
    const taught = (...ids: string[]) => ({ taughtSubtopics: ids.map((id) => ({ id })) });

    await expect(done(l1, taught(what), otherFaculty)).rejects.toMatchObject({ status: 403 });
    await expect(done(l1, taught(what), coordinator)).rejects.toMatchObject({ status: 403 });
    await expect(done(l1, {})).rejects.toMatchObject({ status: 400 }); // nothing is recorded automatically
    expect(await prisma.teachingProgressRecord.count({ where: { planId } })).toBe(0);

    // Lecture 1 plans "What is DBMS?" and "File system vs DBMS"; the faculty taught the first and a future subtopic.
    const first = await done(l1, { ...taught(what, three), remarks: "Taught early" });
    expect(first.status).toBe("COMPLETED");
    const records = await prisma.teachingProgressRecord.findMany({ where: { lectureId: l1.id, voidedAt: null } });
    expect(records.map((r) => r.subtopicId).sort()).toEqual([what, three].sort());
    const early = records.find((r) => r.subtopicId === three)!;
    expect(early).toMatchObject({ completedById: faculty.userId, lectureId: l1.id, note: "Taught early", isFinal: true });
    const planned = (await prisma.sectionPlanSubtopic.findUniqueOrThrow({ where: { id: three } })).plannedSessionId;
    expect(planned).not.toBe(l1.plannedSessionId); // planned assignment is untouched
    expect(early.plannedSessionId).toBe(planned);
    expect((await prisma.sectionPlanSubtopic.findUniqueOrThrow({ where: { id: fs } })).plannedSessionId).toBe(l1.plannedSessionId); // planned but untaught stays pending

    // The same subtopic again, sequentially and concurrently: exactly one final record may ever exist.
    await expect(done(l2, taught(what))).rejects.toMatchObject({ status: 409 });
    const [a, b] = await Promise.allSettled([done(l2, taught(advantages)), done(l3, taught(advantages))]);
    expect([a.status, b.status].sort()).toEqual(["fulfilled", "rejected"]);
    expect(await prisma.teachingProgressRecord.count({ where: { planId, voidedAt: null, isFinal: true } })).toBe(3);

    const view = await getSectionTeaching(coordinator, planId);
    const find = (name: string) => view.topics.flatMap((t) => t.subtopics).find((x) => x.name === name)!;
    expect(find("File system vs DBMS").done).toBe(false);
    expect(find("Three schema architecture")).toMatchObject({ done: true, differentLecture: true });
    expect(view.topics.find((t) => t.name === "Introduction to DBMS")!.subtopics.some((x) => !x.done)).toBe(true); // topic completion is derived
  });

  it("supports 'no syllabus subtopic', rejects a type mismatch and tracks partial sessions for multi-session subtopics", async () => {
    const pending = (await lectures()).filter((l) => l.status === "SCHEDULED");
    const theory = pending.filter((l) => l.type === "THEORY");
    const practical = pending.find((l) => l.type === "PRACTICAL")!;
    const none = await done(practical, { noSyllabusTopic: true });
    expect(none.status).toBe("COMPLETED");
    expect(await prisma.teachingProgressRecord.count({ where: { lectureId: practical.id } })).toBe(0);

    await expect(done(theory[0], { taughtSubtopics: [{ id: await sid("DDL") }] })).rejects.toMatchObject({ status: 400 });
    expect((await prisma.lectureSession.findUniqueOrThrow({ where: { id: theory[0].id } })).status).toBe("SCHEDULED");

    const lang = await sid("Database languages");
    await expect(done(theory[0], { taughtSubtopics: [{ id: await sid("Keys"), complete: false }] })).rejects.toMatchObject({ status: 400 }); // single-session subtopic
    await done(theory[0], { taughtSubtopics: [{ id: lang, complete: false }] });
    expect((await prisma.teachingProgressRecord.findFirstOrThrow({ where: { subtopicId: lang, voidedAt: null } })).isFinal).toBe(false);
  });

  it("reports subtopic coverage, schedule completion, pace and out-of-order teaching from the records", async () => {
    const { rows, summary } = await getTeachingDashboard(coordinator, { subject: subjectId });
    const row = rows[0];
    expect(row.coverage).toMatchObject({ total: 9, completed: 3, pending: 6, usesPartial: true });
    expect(row.coverage.completed).toBe(row.types.THEORY.completed + row.types.PRACTICAL.completed);
    expect(row.schedule.scheduled).toBe(6);
    expect(row.schedule.completed).toBe(4);
    expect(row.outOfOrder).toBeGreaterThan(0);
    expect(row.differentLecture).toBeGreaterThan(0);
    expect(row.counts).toEqual({ modules: 2, topics: 4, subtopics: 9 });
    expect(summary).toMatchObject({ plans: 1, subtopics: 9, completed: 3 });
    expect(row.facultyActivity[0]).toMatchObject({ facultyId: faculty.userId });
    await expect(getTeachingDashboard(otherCoordinator, { subject: subjectId })).resolves.toMatchObject({ rows: [] });
  });

  it("corrects a record only through an explicit, audited void; the subtopic can then be taught again", async () => {
    const record = await prisma.teachingProgressRecord.findFirstOrThrow({ where: { planId, voidedAt: null, note: "Taught early", subtopic: { name: "Three schema architecture" } } });
    await expect(voidProgressRecord(faculty, record.id, "Mistake entered")).rejects.toMatchObject({ status: 403 });
    await expect(voidProgressRecord(otherCoordinator, record.id, "Mistake entered")).rejects.toMatchObject({ status: 403 });
    await voidProgressRecord(coordinator, record.id, "Mistake entered");
    await expect(voidProgressRecord(coordinator, record.id, "Mistake entered")).rejects.toMatchObject({ status: 409 });
    expect(await prisma.teachingProgressRecord.findUniqueOrThrow({ where: { id: record.id } })).toMatchObject({ voidedById: coordinator.userId, voidReason: "Mistake entered", completedById: faculty.userId });
    expect(await prisma.auditLog.count({ where: { action: "TEACHING_PROGRESS_CORRECTED", targetId: record.lectureId } })).toBe(1);
    expect((await getTeachingDashboard(coordinator, { subject: subjectId })).rows[0].coverage.completed).toBe(2);

    const redo = (await lectures()).find((l) => l.status === "SCHEDULED" && l.type === "THEORY")!;
    await done(redo, { taughtSubtopics: [{ id: record.subtopicId! }, { id: await sid("Database languages") }] });
    expect(await prisma.teachingProgressRecord.count({ where: { subtopicId: record.subtopicId!, voidedAt: null } })).toBe(1);
    expect(await prisma.teachingProgressRecord.count({ where: { subtopicId: record.subtopicId! } })).toBe(2); // history kept
  });

  it("keeps section snapshots independent of later master versions and customizes them without losing history", async () => {
    const next = await createVersion(coordinator, subjectId, createVersionSchema.parse({}));
    expect((await getTeachingPlan(coordinator, next.id)).totals.subtopics).toBe(9);
    await saveTeachingPlan(coordinator, next.id, saveTeachingPlanSchema.parse({ tree: { modules: tree.modules.slice(0, 1) } }));
    await publishVersion(coordinator, next.id, { changeSummary: "Dropped module 2" });
    expect((await getSectionTeaching(coordinator, planId)).totals.subtopics).toBe(9);

    const view = await getSectionTeaching(coordinator, planId);
    const intro = view.topics.find((t) => t.name === "Introduction to DBMS")!;
    const done1 = intro.subtopics.find((x) => x.name === "What is DBMS?")!;
    const pend = intro.subtopics.find((x) => x.name === "File system vs DBMS")!;
    await expect(updateSectionSubtopic(faculty, planId, pend.id, sectionSubtopicPatchSchema.parse({ plannedLecture: 2 }))).rejects.toMatchObject({ status: 403 });
    await expect(updateSectionSubtopic(coordinator, planId, done1.id, sectionSubtopicPatchSchema.parse({ plannedLecture: 2 }))).rejects.toMatchObject({ status: 409 }); // already taught
    const moved = await updateSectionSubtopic(coordinator, planId, pend.id, sectionSubtopicPatchSchema.parse({ plannedLecture: 2 }));
    expect(moved.lectures.find((l) => l.subtopicIds.includes(pend.id))?.number).toBe(2);
    expect(moved.reconciliation.ok).toBe(true);
    const added = await addSectionSubtopic(coordinator, planId, intro.id, sectionSubtopicSchema.parse({ name: "Extra", plannedLecture: 7, type: "THEORY" }));
    expect(added.totals).toMatchObject({ subtopics: 10, lectures: 7 });
    expect(added.reconciliation.ok).toBe(true);
    await expect(removeSectionSubtopic(coordinator, planId, done1.id)).rejects.toMatchObject({ status: 409 }); // progress must be voided first
    const extra = added.topics.flatMap((t) => t.subtopics).find((x) => x.name === "Extra")!;
    const removed = await removeSectionSubtopic(coordinator, planId, extra.id);
    expect(removed.totals).toMatchObject({ subtopics: 9, lectures: 6 });
    expect(await prisma.auditLog.count({ where: { action: "TEACHING_PLAN_SECTION_CUSTOMIZED", targetId: planId } })).toBeGreaterThanOrEqual(3);

    const topic = await addSectionTopic(coordinator, planId, sectionTopicSchema.parse({ name: "Transactions", type: "THEORY", moduleTitle: "Module 1" }));
    expect(topic.totals.topics).toBe(5);
  });

  it("protects plans with history from deletion and reports the subtopic cascade", async () => {
    await expect(deletePlan(coordinator, planId)).rejects.toMatchObject({ status: 409 });
    const draft = await createVersion(coordinator, subjectId, createVersionSchema.parse({}));
    const preview = await previewDraftDeletion(coordinator, draft.id);
    expect(preview.impact.map((c) => c.resourceType)).toEqual(expect.arrayContaining(["teaching_plan_subtopic", "teaching_plan_topic", "teaching_plan_module"]));
  });

  it("lets subtopics taught in an extra class count towards syllabus coverage without touching required lecture completion", async () => {
    const subtopic = await prisma.sectionPlanSubtopic.findFirstOrThrow({
      where: { planId, type: "THEORY", archivedAt: null, expectedSessions: 1, progress: { none: { voidedAt: null } } },
    });
    const progress = async () => (await getOverview(coordinator, { subject: subjectId })).subjects[0].progress.total;
    const coverage = async () => (await getTeachingDashboard(coordinator, { subject: subjectId })).rows[0].coverage;
    const before = { progress: await progress(), coverage: await coverage() };

    const slots = await prisma.academicTimeSlot.findMany({ where: { calendarId }, orderBy: { number: "asc" } });
    let extra: Awaited<ReturnType<typeof createExtraClass>> | undefined;
    for (let day = 0; day < 28 && !extra; day++) {
      const date = addDays(start, day);
      if ([0, 6].includes(new Date(`${date}T00:00:00Z`).getUTCDay())) continue;
      for (const slot of slots) {
        extra = await createExtraClass(coordinator, { subjectId, sectionId, academicYear: YEAR, type: "THEORY", topic: "Revision", facultyId: faculty.userId, date, slotId: slot.id, reason: "Revision before the exam" }).catch(() => undefined);
        if (extra) break;
      }
    }
    expect(extra?.kind).toBe("EXTRA");
    const held = await done(extra!, { taughtSubtopics: [{ id: subtopic.id }] });
    expect(held.status).toBe("COMPLETED");

    const after = { progress: await progress(), coverage: await coverage() };
    expect(after.progress).toMatchObject({ required: before.progress.required, completed: before.progress.completed, pending: before.progress.pending });
    expect(after.progress.extraCompleted).toBe(before.progress.extraCompleted + 1);
    expect(after.coverage.completed).toBe(before.coverage.completed + 1);
  });
});
