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
  completeLecture,
  createExtraClass,
  createPlan,
  generateDraft,
  getExtraClassReport,
  getOverview,
  getProgressReport,
  getSyllabusDetail,
  getTeachingDashboard,
  listHistoryPage,
  listLectures,
  markNotConducted,
  planSchema,
  publishDraft,
  rescheduleLecture,
  saveCalendar,
  updatePlan,
  updatePlanSchema,
} from "@/modules/academic-operations";
import { summarizeProgress, type SessionFact } from "@/modules/academic-operations/calc";
import { loadCalendarRow, toCalendarInput } from "@/modules/academic-operations/data";
import { addDays, sectionRange, weekStart } from "@/modules/academic-operations/engine";
import { todayIso } from "@/modules/academic-operations/shared";
import { createVersion, createVersionSchema, publishVersion, saveTeachingPlan, saveTeachingPlanSchema } from "@/modules/subjects";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `rp-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } satisfies Actor;
}

const tree = saveTeachingPlanSchema.parse({
  tree: { modules: [{ title: "Module 1", topics: [{ name: "Basics", type: "THEORY", subtopics: [{ name: "Basic 1", plannedLecture: 1, type: "THEORY", expectedSessions: 2 }, { name: "Basic 2", plannedLecture: 2, type: "THEORY" }] }] }] },
}).tree;

describe.skipIf(!configured)("reporting (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let otherCoordinator: Actor;
  let faculty: Actor;
  let otherFaculty: Actor;
  let student: Actor;
  let deptA: string;
  let deptB: string;
  let sectionId: string;
  let flatSubject: string;
  let structuredSubject: string;
  let flatPlan: string;
  let structuredPlan: string;
  let calendarId: string;
  let slot1: string;
  const start = addDays(weekStart(todayIso()), 7);
  const flatRows = async () => (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.planId === flatPlan).sort((a, b) => a.sequence! - b.sequence!);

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
    const created = await prisma.user.create({ data: { id: randomUUID(), name: "Student", email: email("s1"), emailVerified: true } });
    await prisma.userRole.create({ data: { userId: created.id, role: "STUDENT" } });
    student = { userId: created.id, name: "Student", email: created.email, roles: ["STUDENT"], studentId: created.id };
    structuredSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-S1`, name: "Structured", credits: 4, semester: 1 }))).id;
    flatSubject = (await createSubject(admin, subjectSchema.parse({ departmentId: deptA, code: `${tag}-F1`, name: "Flat", credits: 4, semester: 1 }))).id;
    await allocateSubjects(admin, { subjectIds: [structuredSubject, flatSubject], semester: 1, academicYear: YEAR, studentIds: [created.id] }).catch(() => undefined);
    for (const subjectId of [structuredSubject, flatSubject]) {
      await assignFaculty(admin, { facultyId: faculty.userId, subjectId, sectionId, academicYear: YEAR });
      await assignFaculty(admin, { facultyId: otherFaculty.userId, subjectId, sectionId, academicYear: YEAR });
    }
    const saved = await saveCalendar(
      coordinator,
      calendarSchema.parse({
        departmentId: deptA, academicYear: YEAR, semester: 1, startDate: start, endDate: addDays(start, 27), workingDays: [1, 2, 3, 4, 5], lectureMinutes: 60,
        slots: [{ number: 1, kind: "LECTURE", start: "09:00", end: "10:00" }, { number: 2, kind: "LECTURE", start: "10:00", end: "11:00" }],
        weekly: [1, 2, 3, 4, 5].flatMap((weekday) => [1, 2].map((slotNumber) => ({ weekday, slotNumber, pattern: "ANY" }))),
        holidays: [],
      }),
    );
    calendarId = saved.id;
    slot1 = saved.slots.find((s) => s.number === 1)!.id;
    await prisma.sectionCalendarAssignment.create({ data: { calendarId, sectionId } });
    const version = await createVersion(admin, structuredSubject, createVersionSchema.parse({}));
    await saveTeachingPlan(coordinator, version.id, saveTeachingPlanSchema.parse({ tree }));
    await publishVersion(coordinator, version.id, { changeSummary: "First release" });
    structuredPlan = (await createPlan(coordinator, planSchema.parse({ subjectId: structuredSubject, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, versionId: version.id }))).id;
    flatPlan = (await createPlan(coordinator, planSchema.parse({ subjectId: flatSubject, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, sessions: [1, 2, 3, 4].map((n) => ({ type: "THEORY", topic: `Flat ${n}` })) }))).id;
    const draft = await generateDraft(coordinator, { calendarId });
    await publishDraft(coordinator, draft.id);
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

  it("counts required and extra classes apart, and cancelled and not-conducted separately", async () => {
    const [a, b, c] = await flatRows();
    await completeLecture(faculty, a.id, { actualDate: todayIso(), actualTopic: "Flat 1" });
    await cancelLecture(coordinator, b.id, { reason: "Hall unavailable", resolution: "LEAVE" });
    await markNotConducted(faculty, c.id, { reason: "Faculty unwell" });
    const extra = await createExtraClass(coordinator, { subjectId: flatSubject, sectionId, academicYear: YEAR, type: "THEORY", topic: "Doubt clearing", facultyId: faculty.userId, date: addDays(start, 24), slotId: slot1, reason: "Revision before the exam" });
    await completeLecture(faculty, extra.id, { actualDate: todayIso(), actualTopic: "Doubt clearing" });

    const overview = await getOverview(coordinator, { subject: flatSubject });
    const row = overview.subjects[0];
    expect(row.progress.total).toMatchObject({ required: 4, scheduled: 2, completed: 1, pending: 3, unscheduled: 2, extraScheduled: 1, extraCompleted: 1, cancelled: 2 });
    expect(row.progress.records).toMatchObject({ cancelled: 1, notConducted: 1 });
    expect(overview.totals).toMatchObject({ required: 4, completed: 1, pending: 3, unscheduled: 2, extraScheduled: 1, extraCompleted: 1, cancelledClasses: 1, notConductedClasses: 1 });
    expect(row.timetable).toBe("INCOMPLETE");
    expect(overview.sections).toHaveLength(1);
    expect(overview.sections[0]).toMatchObject({ sectionId, plans: 1, timetable: "INCOMPLETE" });
    expect(overview.timetable).toMatchObject({ sections: 1, incomplete: 1, complete: 0 });
    expect(overview.attention.some((i) => i.kind === "INCOMPLETE_TIMETABLE")).toBe(true);
    // Two subjects in the section: its row adds both, with schedule pace computed on the sums.
    const section = (await getOverview(coordinator, {})).sections[0];
    expect(section.progress.total.required).toBe(4 + 2);
  });

  /** Independent reference: read the rows and apply the plain-TypeScript `summarizeProgress`. */
  async function reference(planId: string, withWindow: boolean) {
    const plan = await prisma.subjectLecturePlan.findUniqueOrThrow({ where: { id: planId }, include: { sessions: { orderBy: { sequence: "asc" } }, lectures: true } });
    const facts: SessionFact[] = plan.lectures.map((l) => ({ kind: l.kind, type: l.type, status: l.status, plannedSessionId: l.plannedSessionId, date: l.date.toISOString().slice(0, 10), originalDate: l.originalDate.toISOString().slice(0, 10), actualDate: l.actualDate ? l.actualDate.toISOString().slice(0, 10) : null }));
    const input = toCalendarInput(await loadCalendarRow(prisma, calendarId));
    const w = sectionRange(input, plan.sectionId);
    return summarizeProgress(plan.sessions, facts, todayIso(), withWindow ? { start: w.startDate, end: w.endDate } : undefined);
  }

  it("aggregates in the database to exactly what the row-by-row reference computes", async () => {
    // Mixed statuses: completed, cancelled (shifted away), not conducted, an extra class, and a started structured plan.
    const lectures = (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.planId === structuredPlan).sort((a, b) => a.sequence! - b.sequence!);
    await cancelLecture(coordinator, lectures[1].id, { reason: "Hall unavailable", resolution: "LEAVE" });
    const overview = await getOverview(coordinator, {});
    for (const planId of [flatPlan, structuredPlan]) {
      const row = overview.subjects.find((s) => s.planId === planId)!;
      expect(row.progress, planId).toEqual(await reference(planId, true));
    }
    const weekly = overview.weekly;
    const sum = (k: "planned" | "completed" | "extra" | "cancelled") => weekly.reduce((n, w) => n + w[k], 0);
    const rows = await prisma.lectureSession.findMany({ where: { calendarId } });
    expect(sum("planned")).toBe(new Set(rows.filter((r) => r.kind === "BASELINE" && r.plannedSessionId).map((r) => r.plannedSessionId)).size);
    expect(sum("completed")).toBe(rows.filter((r) => r.kind === "BASELINE" && r.status === "COMPLETED").length);
    expect(sum("extra")).toBe(rows.filter((r) => r.kind === "EXTRA" && r.status === "COMPLETED").length);
    expect(sum("cancelled")).toBe(rows.filter((r) => r.status === "CANCELLED" || r.status === "NOT_CONDUCTED").length);
    // Faculty-wise rows add up to the same totals; paging never changes them.
    const t = overview.totals;
    expect(overview.faculty.reduce((n, f) => n + f.progress.total.required, 0)).toBe(t.required);
    expect(overview.sections.reduce((n, x) => n + x.progress.total.completed, 0)).toBe(t.completed);
    const page1 = await getProgressReport(coordinator, {}, { pageSize: 1 });
    expect(page1.totals).toEqual(t);
    // Filters are applied before aggregating: one subject's report is that subject's numbers only.
    const one = await getOverview(coordinator, { subject: flatSubject });
    expect(one.totals.required).toBe(overview.subjects.find((s) => s.planId === flatPlan)!.progress.total.required);
    expect(one.faculty).toHaveLength(1);
  });

  it("handles empty and partially configured semesters", async () => {
    // A plan whose semester has no calendar yet, and a plan with no sessions at all.
    const bare = await prisma.subject.create({ data: { code: `${tag}-E1`, name: "No calendar", departmentId: deptA, semester: 1, credits: 1 } });
    const plan = await prisma.subjectLecturePlan.create({ data: { subjectId: bare.id, sectionId, academicYear: "2099-00", semester: 1, facultyId: faculty.userId, createdById: faculty.userId } });
    await prisma.plannedLectureSession.createMany({ data: [1, 2].map((n) => ({ planId: plan.id, sequence: n, type: "THEORY" as const, topic: `T${n}` })) });
    const empty = await prisma.subjectLecturePlan.create({ data: { subjectId: flatSubject, sectionId, academicYear: "2099-01", semester: 1, facultyId: faculty.userId, createdById: faculty.userId } });
    const o = await getOverview(coordinator, { academicYear: "2099-00" });
    expect(o.subjects).toHaveLength(1);
    expect(o.subjects[0].progress.total).toMatchObject({ required: 2, scheduled: 0, unscheduled: 2, completed: 0, pending: 2, expected: 0 });
    expect(o.subjects[0].timetable).toBe("INCOMPLETE");
    expect(o.weekly).toEqual([]);
    const none = await getOverview(coordinator, { academicYear: "2099-01" });
    expect(none.subjects[0]).toMatchObject({ planId: empty.id, timetable: "NO_PLAN" });
    expect(none.totals).toMatchObject({ required: 0, plans: 1 });
    expect((await getOverview(coordinator, { academicYear: "2100-01" })).totals.plans).toBe(0);
    await prisma.subjectLecturePlan.deleteMany({ where: { id: { in: [plan.id, empty.id] } } });
    await prisma.subject.delete({ where: { id: bare.id } });
  });

  it("reports progress by section, then by subject, in the same numbers as the overview", async () => {
    const report = await getProgressReport(coordinator, {});
    expect(report.level).toBe("SECTIONS");
    expect(report.sections).toHaveLength(1);
    expect(report.totals.required).toBe(6);
    const drilled = await getProgressReport(coordinator, {}, { sectionId });
    expect(drilled.level).toBe("SUBJECTS");
    expect(drilled.subjects.map((s) => s.subjectId).sort()).toEqual([flatSubject, structuredSubject].sort());
    expect(drilled.section?.sectionId).toBe(sectionId);
    const paged = await getProgressReport(coordinator, {}, { sectionId, pageSize: 1 });
    expect(paged).toMatchObject({ total: 2, pageSize: 1 });
    expect(paged.subjects).toHaveLength(1);
  });

  it("keeps reports inside each viewer's scope and away from students", async () => {
    expect((await getOverview(otherCoordinator, {})).subjects).toHaveLength(0);
    expect((await getOverview(otherCoordinator, { dept: deptA })).subjects).toHaveLength(0);
    expect((await getProgressReport(otherCoordinator, {})).sections).toHaveLength(0);
    expect((await getOverview(otherFaculty, {})).subjects).toHaveLength(0);
    expect((await getOverview(faculty, { faculty: otherFaculty.userId })).subjects).toHaveLength(0);
    expect((await getOverview(faculty, {})).subjects).toHaveLength(2);
    await expect(getOverview(student, {})).rejects.toMatchObject({ status: 403 });
    await expect(getProgressReport(student, {})).rejects.toMatchObject({ status: 403 });
    await expect(getExtraClassReport(student, {})).rejects.toMatchObject({ status: 403 });
    await expect(getTeachingDashboard(student, {})).rejects.toMatchObject({ status: 403 });
    await expect(getSyllabusDetail(student, structuredPlan)).rejects.toMatchObject({ status: 403 });
    await expect(getSyllabusDetail(otherFaculty, structuredPlan)).rejects.toMatchObject({ status: 403 });
    await expect(getSyllabusDetail(otherCoordinator, structuredPlan)).rejects.toMatchObject({ status: 403 });
    await expect(listHistoryPage(student, {})).resolves.toMatchObject({ total: 0, rows: [] });
  });

  it("reports extra classes on their own with subject, section and faculty breakdowns and reasons", async () => {
    const report = await getExtraClassReport(coordinator, {});
    expect(report.totals).toMatchObject({ scheduled: 1, completed: 1, cancelled: 0, notConducted: 0 });
    expect(report.bySubject).toHaveLength(1);
    expect(report.bySubject[0]).toMatchObject({ scheduled: 1, completed: 1 });
    expect(report.bySection).toHaveLength(1);
    expect(report.byFaculty[0].label).toBe("faculty");
    expect(report.reasons).toMatchObject({ total: 1, page: 1 });
    expect(report.reasons.rows[0]).toMatchObject({ reason: "Revision before the exam", status: "COMPLETED" });
    expect((await getExtraClassReport(otherCoordinator, {})).reasons.total).toBe(0);
    expect((await getExtraClassReport(otherFaculty, {})).reasons.total).toBe(0);
    expect((await getExtraClassReport(faculty, {})).reasons.total).toBe(1);
  });

  it("reads the syllabus from the same records the class drawer writes, including partial sessions", async () => {
    const lectures = (await listLectures(admin, { calendarId, kind: "BASELINE" })).filter((l) => l.planId === structuredPlan).sort((a, b) => a.sequence! - b.sequence!);
    const basic1 = await prisma.sectionPlanSubtopic.findFirstOrThrow({ where: { planId: structuredPlan, name: "Basic 1" } });
    await completeLecture(faculty, lectures[0].id, { actualDate: todayIso(), taughtSubtopics: [{ id: basic1.id, complete: false }] });
    const detail = await getSyllabusDetail(coordinator, structuredPlan);
    expect(detail.records).toHaveLength(1);
    expect(detail.records[0]).toMatchObject({ subtopic: "Basic 1", isFinal: false, voided: null, lectureKind: "BASELINE" });
    const sub = detail.teaching.topics[0].subtopics.find((s) => s.name === "Basic 1")!;
    expect(sub).toMatchObject({ done: false, partialSessions: 1, expectedSessions: 2 });
    expect((await getSyllabusDetail(faculty, structuredPlan)).records).toHaveLength(1);
    const dash = await getTeachingDashboard(coordinator, { plan: structuredPlan });
    expect(dash.rows).toHaveLength(1);
    expect(dash.rows[0].programLabel).toEqual(expect.any(String));
  });

  it("pages the change history exactly, filters by category and date, and shows each event once", async () => {
    const [l1] = await flatRows();
    const target = (await flatRows()).find((l) => l.status === "SCHEDULED" && l.id !== l1.id);
    if (target) await rescheduleLecture(coordinator, target.id, { date: addDays(target.date, 21), slotId: slot1, reason: "Seminar" }).catch(() => undefined);
    // Plan-level faculty change writes a per-class row for every moved class; the history shows only the plan event.
    await updatePlan(coordinator, structuredPlan, updatePlanSchema.parse({ facultyId: otherFaculty.userId, theoryRoomId: null, practicalRoomId: null, propagate: "FUTURE_UNCHANGED", acknowledgeImpact: true }));

    // The coordinator's scope is this test's own department, so the exact counts hold even when the database also holds other (for example demo) schedule history.
    const all = await listHistoryPage(coordinator, {}, { pageSize: 500 });
    const ids = all.rows.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(all.total).toBe(all.rows.length);
    // Publishing is one event, not one line per class; plan propagation is one event, not one per class.
    expect(all.rows.filter((r) => r.action === "TIMETABLE_PUBLISHED")).toHaveLength(1);
    expect(all.rows.filter((r) => r.action === "CREATED" && (r.reason ?? "").startsWith("Published"))).toHaveLength(0);
    expect(all.rows.filter((r) => r.action === "REASSIGNED" && r.reason === "Plan faculty changed")).toHaveLength(0);
    expect(all.rows.some((r) => r.action === "PLAN_FACULTY_PROPAGATED")).toBe(true);
    expect(all.rows.some((r) => r.action === "CREATED" && r.entity.includes("Flat") === false && r.reason === "Revision before the exam")).toBe(true);

    const first = await listHistoryPage(coordinator, {}, { page: 1, pageSize: 3 });
    const second = await listHistoryPage(coordinator, {}, { page: 2, pageSize: 3 });
    expect(first.total).toBe(all.total);
    expect(first.rows.map((r) => r.id)).toEqual(ids.slice(0, 3));
    expect(second.rows.map((r) => r.id)).toEqual(ids.slice(3, 6));

    const timetable = await listHistoryPage(admin, { category: "timetable" }, { pageSize: 100 });
    expect(timetable.rows.length).toBeGreaterThan(0);
    expect(timetable.rows.every((r) => r.source === "SCHEDULE")).toBe(true);
    const classes = await listHistoryPage(admin, { category: "classes" }, { pageSize: 100 });
    expect(classes.rows.every((r) => r.source === "LECTURE")).toBe(true);
    expect(classes.rows.some((r) => r.action === "CANCELLED")).toBe(true);
    const syllabus = await listHistoryPage(admin, { category: "syllabus" }, { pageSize: 100 });
    expect(syllabus.rows.every((r) => r.action !== "CREATED")).toBe(true);
    const future = await listHistoryPage(admin, { from: addDays(todayIso(), 2) }, { pageSize: 100 });
    expect(future.total).toBe(0);
    // The date range is inclusive of both ends; a department's coordinator sees exactly its own events, another department's none.
    const own = await listHistoryPage(coordinator, {}, { pageSize: 500 });
    expect(own.total).toBeGreaterThan(5);
    expect((await listHistoryPage(coordinator, { from: todayIso(), to: todayIso() }, { pageSize: 500 })).total).toBe(own.total);
    expect((await listHistoryPage(coordinator, { to: addDays(todayIso(), -1) }, { pageSize: 500 })).total).toBe(0);
    expect((await listHistoryPage(otherCoordinator, {}, { pageSize: 500 })).total).toBe(0);
    expect(all.total).toBeGreaterThanOrEqual(own.total);
    const mine = await listHistoryPage(faculty, {}, { pageSize: 500 });
    expect(mine.rows.every((r) => r.source === "LECTURE" || r.action !== "TIMETABLE_PUBLISHED")).toBe(true);
  });

  it("does not silently cut a large department off at a fixed number of plans", async () => {
    const count = 320;
    const subjects = Array.from({ length: count }, (_, i) => ({ id: randomUUID(), code: `${tag}-X${i}`, name: `Bulk ${i}`, departmentId: deptA, semester: 1, credits: 1 }));
    await prisma.subject.createMany({ data: subjects as never });
    await prisma.subjectLecturePlan.createMany({ data: subjects.map((s) => ({ subjectId: s.id, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, createdById: faculty.userId })) });
    const overview = await getOverview(coordinator, {});
    expect(overview.subjects.length).toBe(count + 2);
    expect(overview.totals.plans).toBe(count + 2);
    expect((await getTeachingDashboard(coordinator, {})).unstructuredPlans).toBe(count + 1);
    const report = await getProgressReport(coordinator, {}, { sectionId, page: 4, pageSize: 100 });
    expect(report.total).toBe(count + 2);
    expect(report.subjects).toHaveLength(count + 2 - 300);
  }, 60000);
});
