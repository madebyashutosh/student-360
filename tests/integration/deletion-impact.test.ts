import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { deleteStructure, previewStructureDeletion } from "@/modules/institution";
import { deletePlan, previewPlanDeletion, previewSessionRemoval, removePlannedSession } from "@/modules/academic-operations";
import { previewDeletion } from "@/modules/deletion";
import { createSubject, createSubjectSchema, deleteSubject, discardDraft, previewDraftDeletion, previewSubjectDeletion, saveOffering } from "@/modules/subjects";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `del-${randomUUID().slice(0, 8)}`;
const YEAR = "2030-31";

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

const confirm = (impactToken: string, overrides: Record<string, unknown> = {}) => ({ acknowledged: true as const, confirmation: "DELETE" as const, impactToken, ...overrides });
const counts = (p: { impact: { resourceType: string; count: number }[] }) => Object.fromEntries(p.impact.map((r) => [r.resourceType, r.count]));

describe.skipIf(!configured)("cascade deletion protection (database)", () => {
  let admin: Actor;
  let coordA: Actor;
  let coordB: Actor;
  let faculty: Actor;
  let student: Actor;
  let deptA: string;
  let deptB: string;
  let sectionId: string;
  let seq = 0;

  const newDepartment = async (semesters = 2) => {
    const n = ++seq;
    const d = await prisma.department.create({ data: { name: `${tag} D${n}`, code: `${tag}-D${n}` } });
    for (let i = 1; i <= semesters; i++) await prisma.semester.create({ data: { departmentId: d.id, number: i, name: `Semester ${i}` } });
    return d.id;
  };
  const newSubject = async (departmentId = deptA) => {
    const n = ++seq;
    return (await createSubject(admin, createSubjectSchema.parse({ departmentId, code: `${tag}-S${n}`.toUpperCase(), name: `Subject ${n}`, credits: 3, semester: 1 }))).id;
  };
  const addDraft = async (subjectId: string, topics: number) =>
    prisma.lecturePlanVersion.create({
      data: { subjectId, version: 1 + (await prisma.lecturePlanVersion.count({ where: { subjectId } })), title: "Draft", status: "DRAFT", createdById: admin.userId, topics: { create: Array.from({ length: topics }, (_, i) => ({ sequence: i + 1, type: "THEORY" as const, topic: `Topic ${i + 1}` })) } },
    });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    for (const d of [deptA, deptB]) await prisma.semester.create({ data: { departmentId: d, number: 1, name: "Semester 1" } });
    const programId = (await prisma.program.create({ data: { departmentId: deptA, code: `${tag}-P`, name: `${tag} Program` } })).id;
    sectionId = (await prisma.section.create({ data: { programId, name: "A", admissionYear: 2024 } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordA = await makeActor("coorda", "ACADEMIC_COORDINATOR", [deptA]);
    coordB = await makeActor("coordb", "ACADEMIC_COORDINATOR", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    student = await makeActor("student", "STUDENT");
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.timetableGeneration.deleteMany({ where: { calendar: dept } });
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.semesterCalendar.deleteMany({ where: dept });
    await prisma.subjectPrerequisite.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }, { summary: { contains: tag } }] } });
    await prisma.section.deleteMany({ where: { program: dept } });
    await prisma.program.deleteMany({ where: dept });
    await prisma.semester.deleteMany({ where: dept });
    await prisma.academicAlertConfig.deleteMany({ where: dept });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
    await prisma.school.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("departments (application-level and database cascades)", () => {
    it("previews every dependent that goes with the department, with exact counts", async () => {
      const id = await newDepartment(3);
      await prisma.academicAlertConfig.create({ data: { departmentId: id, attentionBehindPercent: 5, criticalBehindPercent: 10, criticalCancellations: 3, attendanceMarginPercent: 5 } });
      const preview = await previewStructureDeletion(admin, "departments", id);
      expect(counts(preview)).toEqual({ semester: 3, academic_alert_config: 1 });
      expect(preview).toMatchObject({ totalAffectedRecords: 4, requiresAcknowledgement: true, blockers: [] });
      expect(await previewDeletion(admin, "department", id)).toEqual(preview);
    });

    it("blocks without confirmation, with a wrong phrase or without acknowledgement, and deletes nothing", async () => {
      const id = await newDepartment(2);
      const { impactToken } = await previewStructureDeletion(admin, "departments", id);
      await expect(deleteStructure(admin, "departments", id)).rejects.toMatchObject({ status: 409, details: { reason: "CONFIRMATION_REQUIRED" } });
      for (const bad of [{ confirmation: "delete" }, { confirmation: "DELETE " }, { confirmation: "" }, { acknowledged: false }]) {
        await expect(deleteStructure(admin, "departments", id, confirm(impactToken, bad) as never)).rejects.toMatchObject({ status: 400 });
      }
      expect(await prisma.semester.count({ where: { departmentId: id } })).toBe(2);
      expect(await prisma.department.count({ where: { id } })).toBe(1);
    });

    it("deletes with the exact confirmation and audits types and counts", async () => {
      const id = await newDepartment(2);
      const { impactToken } = await previewStructureDeletion(admin, "departments", id);
      await deleteStructure(admin, "departments", id, confirm(impactToken));
      expect(await prisma.department.count({ where: { id } })).toBe(0);
      expect(await prisma.semester.count({ where: { departmentId: id } })).toBe(0);
      const entry = await prisma.auditLog.findFirst({ where: { action: "STRUCTURE_DELETED", targetId: id } });
      expect(entry?.actorId).toBe(admin.userId);
      expect(entry?.changes).toMatchObject({ kind: "departments", cascade: { semester: 2 }, totalAffectedRecords: 2 });
    });

    it("requires a new confirmation when the affected records changed after the preview", async () => {
      const id = await newDepartment(2);
      const stale = await previewStructureDeletion(admin, "departments", id);
      await prisma.semester.create({ data: { departmentId: id, number: 3, name: "Semester 3" } });
      const err = await deleteStructure(admin, "departments", id, confirm(stale.impactToken)).catch((e) => e);
      expect(err).toMatchObject({ status: 409, details: { reason: "IMPACT_CHANGED", preview: { totalAffectedRecords: 3 } } });
      expect(await prisma.semester.count({ where: { departmentId: id } })).toBe(3);
      await deleteStructure(admin, "departments", id, confirm(err.details.preview.impactToken));
      expect(await prisma.department.count({ where: { id } })).toBe(0);
    });

    it("reports restrictive dependencies separately and refuses the delete", async () => {
      const id = await newDepartment(1);
      await prisma.program.create({ data: { departmentId: id, code: `${tag}-RP`, name: "Restricting program" } });
      const preview = await previewStructureDeletion(admin, "departments", id);
      expect(preview.blockers).toEqual([{ label: "Programs", count: 1 }]);
      expect(counts(preview)).toEqual({ semester: 1 });
      const { impactToken } = preview;
      await expect(deleteStructure(admin, "departments", id, confirm(impactToken))).rejects.toMatchObject({ status: 409 });
      expect(await prisma.semester.count({ where: { departmentId: id } })).toBe(1);
    });

    it("rolls everything back when the transaction fails after the cascade ran", async () => {
      const id = await newDepartment(2);
      const { impactToken } = await previewStructureDeletion(admin, "departments", id);
      // The audit row references a user that does not exist, so the last statement of the transaction fails.
      const ghost: Actor = { ...admin, userId: randomUUID() };
      await expect(deleteStructure(ghost, "departments", id, confirm(impactToken))).rejects.toBeDefined();
      expect(await prisma.department.count({ where: { id } })).toBe(1);
      expect(await prisma.semester.count({ where: { departmentId: id } })).toBe(2);
    });

    it("lets only one of two concurrent confirmed deletes succeed", async () => {
      const id = await newDepartment(2);
      const { impactToken } = await previewStructureDeletion(admin, "departments", id);
      const results = await Promise.allSettled([deleteStructure(admin, "departments", id, confirm(impactToken)), deleteStructure(admin, "departments", id, confirm(impactToken))]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect([404, 409]).toContain(failed.reason.status);
      expect(await prisma.department.count({ where: { id } })).toBe(0);
    });

    it("keeps the simple flow for structure without dependants", async () => {
      const school = await prisma.school.create({ data: { code: `${tag}-SC`, name: "Empty school" } });
      const preview = await previewStructureDeletion(admin, "schools", school.id);
      expect(preview).toMatchObject({ requiresAcknowledgement: false, totalAffectedRecords: 0, impact: [] });
      await deleteStructure(admin, "schools", school.id);
      expect(await prisma.school.count({ where: { id: school.id } })).toBe(0);
    });

    it("explains why a section in use cannot be deleted without calling it a cascade", async () => {
      await prisma.semester.deleteMany({ where: { departmentId: deptA, number: 99 } });
      await prisma.studentProfile.create({ data: { userId: student.userId, admissionNumber: `${tag}-A9`, admissionYear: 2024, semester: 1, sectionId } });
      const preview = await previewStructureDeletion(admin, "sections", sectionId);
      expect(preview.impact).toEqual([]);
      expect(preview.requiresAcknowledgement).toBe(false);
      await expect(deleteStructure(admin, "sections", sectionId)).rejects.toMatchObject({ status: 409 });
      await prisma.studentProfile.delete({ where: { userId: student.userId } });
    });
  });

  describe("subjects and lecture plan versions (nested cascades)", () => {
    it("counts drafts, their topics, offerings and prerequisite links, then deletes them together", async () => {
      const subjectId = await newSubject();
      const other = await newSubject();
      await addDraft(subjectId, 3);
      await saveOffering(admin, subjectId, { departmentId: deptB, semester: 1 });
      await prisma.subjectPrerequisite.create({ data: { subjectId, prerequisiteId: other } });
      const preview = await previewSubjectDeletion(admin, subjectId);
      expect(counts(preview)).toEqual({ lecture_plan_version: 1, lecture_plan_topic: 3, subject_offering: 2, subject_prerequisite: 1 });
      expect(preview.totalAffectedRecords).toBe(7);
      await expect(deleteSubject(admin, subjectId)).rejects.toMatchObject({ status: 409, details: { reason: "CONFIRMATION_REQUIRED" } });
      await deleteSubject(admin, subjectId, confirm(preview.impactToken));
      expect(await prisma.subject.count({ where: { id: subjectId } })).toBe(0);
      expect(await prisma.lecturePlanVersionTopic.count({ where: { version: { subjectId } } })).toBe(0);
      expect(await prisma.subjectOffering.count({ where: { subjectId } })).toBe(0);
      const entry = await prisma.auditLog.findFirst({ where: { action: "SUBJECT_DELETED", targetId: subjectId } });
      expect(entry?.changes).toMatchObject({ totalAffectedRecords: 7, cascade: { lecture_plan_topic: 3 } });
    });

    it("refuses when a restrictive dependency exists and keeps the dependants", async () => {
      const subjectId = await newSubject();
      const dependent = await newSubject();
      await prisma.subjectPrerequisite.create({ data: { subjectId: dependent, prerequisiteId: subjectId } });
      const preview = await previewSubjectDeletion(admin, subjectId);
      expect(preview.blockers).toContainEqual({ label: "Subjects that require it", count: 1 });
      await expect(deleteSubject(admin, subjectId, confirm(preview.impactToken))).rejects.toMatchObject({ status: 409 });
      expect(await prisma.subjectOffering.count({ where: { subjectId } })).toBe(1);
    });

    it("discards a draft with topics only after confirmation, and a topic-less draft without", async () => {
      const subjectId = await newSubject();
      const draft = await addDraft(subjectId, 2);
      const preview = await previewDraftDeletion(admin, draft.id);
      expect(counts(preview)).toEqual({ lecture_plan_topic: 2 });
      await expect(discardDraft(admin, draft.id)).rejects.toMatchObject({ status: 409 });
      await discardDraft(admin, draft.id, confirm(preview.impactToken));
      expect(await prisma.lecturePlanVersion.count({ where: { id: draft.id } })).toBe(0);

      const empty = await addDraft(subjectId, 0);
      expect(await previewDraftDeletion(admin, empty.id)).toMatchObject({ requiresAcknowledgement: false });
      await discardDraft(admin, empty.id);
      expect(await prisma.lecturePlanVersion.count({ where: { id: empty.id } })).toBe(0);
    });

    it("never deletes published history", async () => {
      const subjectId = await newSubject();
      const published = await prisma.lecturePlanVersion.create({ data: { subjectId, version: 1, title: "Live", status: "PUBLISHED", createdById: admin.userId } });
      await expect(discardDraft(admin, published.id)).rejects.toMatchObject({ status: 409 });
      expect((await previewSubjectDeletion(admin, subjectId)).blockers).toContainEqual({ label: "Published or archived lecture plan versions", count: 1 });
    });
  });

  describe("section lecture plans and planned sessions (nested cascades without double-counting)", () => {
    let planId: string;
    let sessionIds: string[];

    beforeAll(async () => {
      const subjectId = await newSubject();
      const plan = await prisma.subjectLecturePlan.create({
        data: {
          subjectId, sectionId, academicYear: YEAR, semester: 1, facultyId: faculty.userId, createdById: admin.userId,
          sessions: { create: [1, 2, 3].map((n) => ({ sequence: n, type: "THEORY" as const, topic: `Session ${n}` })) },
        },
        include: { sessions: { orderBy: { sequence: "asc" } } },
      });
      planId = plan.id;
      sessionIds = plan.sessions.map((s) => s.id);
      const calendar = await prisma.semesterCalendar.create({ data: { departmentId: deptA, academicYear: YEAR, semester: 1, startDate: new Date("2030-07-01"), endDate: new Date("2030-11-30"), workingDays: [1, 2, 3], createdById: admin.userId } });
      const slot = await prisma.academicTimeSlot.create({ data: { calendarId: calendar.id, number: 1, startMinutes: 540, endMinutes: 600 } });
      const generation = await prisma.timetableGeneration.create({ data: { calendarId: calendar.id, version: 1, params: {}, report: {}, createdById: admin.userId } });
      await prisma.timetableEntry.createMany({
        data: sessionIds.slice(0, 2).map((plannedSessionId, i) => ({ generationId: generation.id, plannedSessionId, date: new Date(`2030-07-0${i + 1}`), slotId: slot.id })),
      });
    });

    it("counts sessions and the timetable entries beneath them once", async () => {
      const preview = await previewPlanDeletion(coordA, planId);
      expect(counts(preview)).toEqual({ planned_session: 3, timetable_entry: 2 });
      expect(preview.totalAffectedRecords).toBe(5);
      const session = await previewSessionRemoval(coordA, planId, sessionIds[0]);
      expect(counts(session)).toEqual({ timetable_entry: 1 });
      expect(await previewSessionRemoval(coordA, planId, sessionIds[2])).toMatchObject({ requiresAcknowledgement: false });
    });

    it("keeps previews free of record contents and ids", async () => {
      const text = JSON.stringify(await previewPlanDeletion(coordA, planId));
      expect(text).not.toContain("Session 1");
      for (const id of sessionIds) expect(text).not.toContain(id);
    });

    it("refuses users outside the department, students and faculty", async () => {
      for (const actor of [coordB, student, faculty]) {
        await expect(previewPlanDeletion(actor, planId)).rejects.toMatchObject({ status: 403 });
        await expect(previewSessionRemoval(actor, planId, sessionIds[0])).rejects.toMatchObject({ status: 403 });
        await expect(deletePlan(actor, planId)).rejects.toMatchObject({ status: 403 });
      }
      await expect(previewDeletion(coordB, "lecture_plan", planId)).rejects.toMatchObject({ status: 403 });
      expect(await prisma.plannedLectureSession.count({ where: { planId } })).toBe(3);
    });

    it("removes a session and its entries after confirmation, then the whole plan", async () => {
      const session = await previewSessionRemoval(coordA, planId, sessionIds[0]);
      await expect(removePlannedSession(coordA, planId, sessionIds[0])).rejects.toMatchObject({ status: 409, details: { reason: "CONFIRMATION_REQUIRED" } });
      await removePlannedSession(coordA, planId, sessionIds[0], confirm(session.impactToken));
      expect(await prisma.timetableEntry.count({ where: { plannedSessionId: sessionIds[0] } })).toBe(0);
      expect(await prisma.plannedLectureSession.count({ where: { planId } })).toBe(2);

      const preview = await previewPlanDeletion(coordA, planId);
      expect(counts(preview)).toEqual({ planned_session: 2, timetable_entry: 1 });
      await deletePlan(coordA, planId, confirm(preview.impactToken));
      expect(await prisma.subjectLecturePlan.count({ where: { id: planId } })).toBe(0);
      expect(await prisma.timetableEntry.count({ where: { plannedSessionId: { in: sessionIds } } })).toBe(0);
      const entry = await prisma.auditLog.findFirst({ where: { action: "SCHEDULE_PLAN_DELETED", targetId: planId } });
      expect(entry?.changes).toMatchObject({ totalAffectedRecords: 3 });
    });
  });

  it("denies subject previews and deletes to users without catalogue rights", async () => {
    const subjectId = await newSubject();
    for (const actor of [student, coordB]) {
      await expect(previewSubjectDeletion(actor, subjectId)).rejects.toMatchObject({ status: 403 });
      await expect(deleteSubject(actor, subjectId)).rejects.toMatchObject({ status: 403 });
    }
    await expect(previewStructureDeletion(faculty, "departments", deptA)).rejects.toMatchObject({ status: 403 });
    expect(await prisma.subject.count({ where: { id: subjectId } })).toBe(1);
  });
});
