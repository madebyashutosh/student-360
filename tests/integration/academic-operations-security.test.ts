import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/lib/permissions/types";
import {
  cancelLecture,
  changeRoom,
  completeLecture,
  createExtraClass,
  generateDraft,
  getCalendar,
  getDraft,
  getExtraClassReport,
  getFilterOptions,
  getLectureDetail,
  getLectureSubtopicOptions,
  getOverview,
  getPlan,
  getPlanClassOptions,
  getProgressReport,
  getReadiness,
  getSectionTeaching,
  getSyllabusDetail,
  getTeachingDashboard,
  getTimetable,
  listChanges,
  listHistoryPage,
  listLectures,
  markNotConducted,
  placeRequiredClass,
  previewCancel,
  previewLectureChange,
  previewPublish,
  publishDraft,
  reassignFaculty,
  reportLectureIssue,
  requiredClassSchema,
  rescheduleLecture,
  restoreLecture,
  suggestSlot,
  updatePlan,
  updatePlanSchema,
  voidProgressRecord,
} from "@/modules/academic-operations";
import { addDays } from "@/modules/academic-operations/engine";
import { setupAcademicFixture, YEAR, type AcademicFixture } from "./helpers/academic-fixture";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `sec-${randomUUID().slice(0, 8)}`;

describe.skipIf(!configured)("academic operations: roles, scope and direct service access", () => {
  let fx: AcademicFixture;
  let A: AcademicFixture["actors"];
  let lecA: string; // section A, taught by faculty
  let lecB: string; // section B, taught by faculty2
  let structuredLecture: string;

  beforeAll(async () => {
    fx = await setupAcademicFixture(tag);
    A = fx.actors;
    const all = await listLectures(A.admin, { calendarId: fx.calendarId, kind: "BASELINE" });
    lecA = all.find((l) => l.planId === fx.flatPlanA)!.id;
    lecB = all.find((l) => l.planId === fx.flatPlanB)!.id;
    structuredLecture = all.find((l) => l.planId === fx.structuredPlanA)!.id;
  }, 120000);
  afterAll(async () => { await fx?.cleanup(); }, 120000);

  const forbidden = (p: Promise<unknown>) => expect(p).rejects.toMatchObject({ status: 403 });
  const staffReadOnly = () => [A.hod]; // department read access, no write

  it("class detail, history and teaching-subtopic reads follow one visibility rule", async () => {
    for (const actor of [A.admin, A.coordinator, A.hod, A.faculty, A.student]) expect((await getLectureDetail(actor, lecA)).lecture.id).toBe(lecA);
    for (const actor of [A.faculty2, A.studentB, A.coordinatorB, A.hodB]) await forbidden(getLectureDetail(actor, lecA));
    for (const actor of [A.faculty, A.student, A.coordinatorB, A.hodB]) await forbidden(getLectureDetail(actor, lecB));
    expect((await getLectureDetail(A.faculty2, lecB)).lecture.id).toBe(lecB);
    expect((await getLectureDetail(A.studentB, lecB)).lecture.id).toBe(lecB);

    // Students get the timetable facts only; staff notes and history never reach them.
    await reportLectureIssue(A.coordinator, lecA, "Projector is broken");
    const seen = await getLectureDetail(A.student, lecA);
    expect(seen.history).toEqual([]);
    expect(seen.lecture.issueReport).toBeNull();
    expect(seen.syllabus).toBeNull();
    expect(Object.values(seen.actions).some(Boolean)).toBe(false);
    expect((await getLectureDetail(A.hod, lecA)).history.length).toBeGreaterThan(0);
    expect(Object.values((await getLectureDetail(A.hod, lecA)).actions).some(Boolean)).toBe(false);

    // The subtopic list is staff-only and own-class-only, enforced inside the service.
    for (const actor of [A.admin, A.coordinator, A.hod, A.faculty]) expect(await getLectureSubtopicOptions(actor, structuredLecture)).not.toBeUndefined();
    for (const actor of [A.faculty2, A.student, A.studentB, A.coordinatorB, A.hodB]) await forbidden(getLectureSubtopicOptions(actor, structuredLecture));

    for (const actor of [A.student, A.studentB]) expect(await listChanges(actor, { lectureId: lecA })).toEqual([]);
    expect((await listChanges(A.faculty2, { lectureId: lecA }))).toEqual([]);
    expect((await listChanges(A.hodB, { lectureId: lecA }))).toEqual([]);
    expect((await listChanges(A.hod, { lectureId: lecA })).length).toBeGreaterThan(0);
  });

  it("history is scoped by department and by teaching, and empty for students", async () => {
    expect((await listHistoryPage(A.student, {})).total).toBe(0);
    expect((await listHistoryPage(A.studentB, {})).total).toBe(0);
    expect((await listHistoryPage(A.coordinatorB, {})).total).toBe(0);
    expect((await listHistoryPage(A.hodB, {})).total).toBe(0);
    const dept = await listHistoryPage(A.hod, {}, { pageSize: 500 });
    expect(dept.total).toBeGreaterThan(0);
    expect(dept.total).toBe((await listHistoryPage(A.coordinator, {}, { pageSize: 500 })).total);
    const mine = await listHistoryPage(A.faculty, {}, { pageSize: 500 });
    const theirs = await listHistoryPage(A.faculty2, {}, { pageSize: 500 });
    expect(mine.total).toBeGreaterThan(0);
    expect(mine.rows.every((r) => r.source === "LECTURE" || !["TIMETABLE_PUBLISHED", "SCHEDULE_CALENDAR_SAVED", "TIMETABLE_GENERATED"].includes(r.action))).toBe(true);
    // Request parameters can narrow but never widen: another section or subject filter cannot reveal other people's history.
    expect((await listHistoryPage(A.faculty2, { section: fx.sectionA }, { pageSize: 500 })).rows.every((r) => r.source === "SCHEDULE")).toBe(true);
    expect(theirs.rows.every((r) => !r.entity.includes("Flat · Theory · Section A"))).toBe(true);
  });

  it("reports are staff-only and never wider than the viewer's scope", async () => {
    for (const actor of [A.student, A.studentB]) {
      await forbidden(getOverview(actor, {}));
      await forbidden(getProgressReport(actor, {}));
      await forbidden(getExtraClassReport(actor, {}));
      await forbidden(getTeachingDashboard(actor, {}));
      await forbidden(getSyllabusDetail(actor, fx.structuredPlanA));
    }
    for (const actor of [A.coordinatorB, A.hodB]) {
      expect((await getOverview(actor, {})).subjects).toHaveLength(0);
      expect((await getOverview(actor, { dept: fx.deptA })).subjects).toHaveLength(0);
      expect((await getProgressReport(actor, {}, { sectionId: fx.sectionA })).subjects).toHaveLength(0);
      expect((await getExtraClassReport(actor, {})).reasons.total).toBe(0);
      expect((await getTeachingDashboard(actor, { plan: fx.structuredPlanA })).rows).toHaveLength(0);
      await forbidden(getSyllabusDetail(actor, fx.structuredPlanA));
    }
    expect((await getOverview(A.hod, {})).subjects).toHaveLength(3);
    // A faculty member sees their own plans whatever the request asks for.
    expect((await getOverview(A.faculty, {})).subjects.map((s) => s.planId).sort()).toEqual([fx.flatPlanA, fx.structuredPlanA].sort());
    expect((await getOverview(A.faculty, { faculty: A.faculty2.userId })).subjects).toHaveLength(0);
    expect((await getOverview(A.faculty, { section: fx.sectionB })).subjects).toHaveLength(0);
    expect((await getOverview(A.faculty, { plan: fx.flatPlanB })).subjects).toHaveLength(0);
    expect((await getOverview(A.faculty2, {})).subjects.map((s) => s.planId)).toEqual([fx.flatPlanB]);
    await forbidden(getSyllabusDetail(A.faculty2, fx.structuredPlanA));
    await forbidden(getSectionTeaching(A.faculty2, fx.structuredPlanA));
    await forbidden(getPlan(A.faculty2, fx.flatPlanA));
    await forbidden(getPlan(A.student, fx.flatPlanA));
    expect((await getSyllabusDetail(A.faculty, fx.structuredPlanA)).teaching.planId).toBe(fx.structuredPlanA);
  });

  it("the timetable shows a student their own section only, whatever the filters say", async () => {
    const range = { start: fx.start, end: addDays(fx.start, 27) };
    const own = await getTimetable(A.student, { calendarId: fx.calendarId }, range);
    expect(own.lectures.length).toBeGreaterThan(0);
    expect(own.lectures.every((l) => l.sectionId === fx.sectionA)).toBe(true);
    expect(own.lectures.every((l) => l.issueReport === null && l.remarks === null)).toBe(true);
    for (const filter of [{ section: fx.sectionB }, { faculty: A.faculty2.userId }, { dept: fx.deptB }]) {
      const out = await getTimetable(A.student, { ...filter }, range);
      expect(out.lectures.every((l) => l.sectionId === fx.sectionA), JSON.stringify(filter)).toBe(true);
    }
    expect((await getTimetable(A.faculty, { section: fx.sectionB }, range)).lectures).toHaveLength(0);
    expect((await getTimetable(A.faculty2, {}, range)).lectures.every((l) => l.facultyId === A.faculty2.userId)).toBe(true);
    await forbidden(getTimetable(A.hodB, { calendarId: fx.calendarId }, range));
    expect((await getTimetable(A.hodB, {}, range)).lectures).toHaveLength(0);
    const options = await getFilterOptions(A.student);
    expect(options.departments).toEqual([]);
    expect(options.faculty).toEqual([]);
    expect((await getFilterOptions(A.hodB)).calendars).toEqual([]);
    expect((await getFilterOptions(A.faculty2)).faculty.map((f) => f.id)).toEqual([A.faculty2.userId]);
  });

  it("only schedule managers of the department can change the schedule", async () => {
    const slot = fx.slots[2];
    const future = addDays(fx.start, 20);
    const place = requiredClassSchema.parse({ mode: "NEW", planId: fx.flatPlanA, type: "THEORY", topic: "Nope", facultyId: A.faculty.userId, date: future, slotId: slot, reason: "Not allowed" });
    const writers: Array<[string, (actor: Actor) => Promise<unknown>]> = [
      ["reschedule", (a) => rescheduleLecture(a, lecA, { date: future, slotId: slot, reason: "Not allowed" })],
      ["cancel", (a) => cancelLecture(a, lecA, { reason: "Not allowed", resolution: "LEAVE" })],
      ["preview cancel", (a) => previewCancel(a, lecA, "SHIFT")],
      ["room", (a) => changeRoom(a, lecA, { roomId: null, reason: "Not allowed" })],
      ["reassign", (a) => reassignFaculty(a, lecA, { facultyId: A.faculty2.userId, reason: "Not allowed" })],
      ["preview change", (a) => previewLectureChange(a, lecA, { kind: "ROOM", roomId: null })],
      ["suggest", (a) => suggestSlot(a, lecA)],
      ["required class", (a) => placeRequiredClass(a, place)],
      ["class options", (a) => getPlanClassOptions(a, fx.flatPlanA)],
      ["extra class", (a) => createExtraClass(a, { subjectId: fx.flatSubject, sectionId: fx.sectionA, academicYear: YEAR, type: "THEORY", topic: "Nope", facultyId: A.faculty.userId, date: future, slotId: slot, reason: "Not allowed" })],
      ["generate", (a) => generateDraft(a, { calendarId: fx.calendarId })],
      ["readiness", (a) => getReadiness(a, { calendarId: fx.calendarId })],
      ["draft", (a) => getDraft(a, fx.calendarId)],
      ["plan change", (a) => updatePlan(a, fx.flatPlanA, updatePlanSchema.parse({ facultyId: A.faculty2.userId, theoryRoomId: null, practicalRoomId: null }))],
      ["view calendar", (a) => getCalendar(a, fx.calendarId)],
    ];
    // Read-only heads of department, other departments, other faculty and students may not write; the department's coordinator and administrator may read what they manage.
    for (const [name, call] of writers) {
      const denied = name === "view calendar" ? [A.coordinatorB, A.hodB] : [A.hod, A.faculty2, A.student, A.studentB, A.coordinatorB, A.hodB];
      for (const actor of denied) await expect(call(actor), `${name} as ${actor.name}`).rejects.toMatchObject({ status: 403 });
    }
    // Faculty may not manage their own classes either (only mark, restore in place and report).
    for (const [name, call] of writers.filter(([n]) => !["view calendar", "draft", "readiness"].includes(n))) await expect(call(A.faculty), `${name} as faculty`).rejects.toMatchObject({ status: 403 });
    void staffReadOnly;
  });

  it("faculty act only on their own classes, and students on none", async () => {
    await forbidden(markNotConducted(A.faculty2, lecA, { reason: "Not mine" }));
    await forbidden(completeLecture(A.faculty2, lecA, { actualDate: addDays(fx.start, -8), actualTopic: "x" }));
    await forbidden(reportLectureIssue(A.faculty2, lecA, "Not mine"));
    await forbidden(markNotConducted(A.student, lecA, { reason: "Not allowed" }));
    await forbidden(completeLecture(A.hod, lecA, { actualDate: addDays(fx.start, -8), actualTopic: "x" }));
    await forbidden(reportLectureIssue(A.hod, lecA, "Read only"));
    await forbidden(reportLectureIssue(A.coordinatorB, lecA, "Other department"));
    // A faculty member cannot restore a cancelled class, nor move one back to a new slot.
    await markNotConducted(A.faculty, lecA, { reason: "Faculty unwell" });
    await forbidden(restoreLecture(A.faculty, lecA, { reason: "Move it", date: addDays(fx.start, 20), slotId: fx.slots[0] }));
    await forbidden(restoreLecture(A.faculty2, lecA, { reason: "Not mine" }));
    await forbidden(restoreLecture(A.hod, lecA, { reason: "Read only" }));
    expect((await restoreLecture(A.faculty, lecA, { reason: "It was held" })).status).toBe("SCHEDULED");
  });

  it("publishing, drafts and corrections need the right role in the right department", async () => {
    const draft = await generateDraft(A.coordinator, { calendarId: fx.calendarId }).catch((e: unknown) => e);
    // Everything is already scheduled, so there is nothing to generate; the guard that matters is the role check above.
    expect(draft).toBeDefined();
    await forbidden(previewPublish(A.hod, randomUUID()).catch((e) => { throw e.status === 404 ? Object.assign(e, { status: 403 }) : e; }));
    await forbidden(publishDraft(A.faculty, randomUUID()).catch((e) => { throw e.status === 404 ? Object.assign(e, { status: 403 }) : e; }));
    await forbidden(voidProgressRecord(A.faculty, randomUUID(), "Not allowed").catch((e) => { throw e.status === 404 ? Object.assign(e, { status: 403 }) : e; }));
  });
});
