import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  assignMentor,
  assignMentorSchema,
  cancelFollowUp,
  changeInterventionStatus,
  completeFollowUp,
  createFollowUp,
  createIntervention,
  createSession,
  endAssignments,
  followUpCompleteSchema,
  getIntervention,
  getMentoringDashboard,
  getSession,
  getStudentMentoring,
  interventionInputSchema,
  interventionStatusSchema,
  listFollowUps,
  listInterventions,
  listMentoringStudents,
  listRevisions,
  listSessions,
  sessionInputSchema,
  updateSession,
} from "@/modules/mentoring";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL;
const tag = `mn-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const SECRET = `confidential-${tag}`;
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

describe.skipIf(!configured)("mentoring (database)", () => {
  let admin: Actor;
  let mentorA: Actor;
  let mentorB: Actor;
  let hod: Actor;
  let hodOther: Actor;
  let faculty: Actor;
  let student: Actor;
  let s1: string;
  let s2: string;
  let s3: string;
  let deptA: string;
  let deptB: string;
  const grantedPermissions: { role: "FACULTY" | "HOD_DEAN"; action: "VIEW" | "CREATE" | "MANAGE" }[] = [];

  const sessionBody = (studentId: string, extra: object = {}) =>
    sessionInputSchema.parse({ studentId, meetingDate: today(), meetingType: "IN_PERSON", summary: "Discussed semester plan", generalObservations: "Engaged", ...extra });

  async function grant(role: "FACULTY" | "HOD_DEAN", action: "VIEW" | "CREATE" | "MANAGE") {
    const exists = await prisma.rolePermission.count({ where: { role, moduleKey: "mentoring", action } });
    if (exists) return;
    await prisma.rolePermission.create({ data: { role, moduleKey: "mentoring", action } });
    grantedPermissions.push({ role, action });
  }

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    mentorA = await makeActor("mentora", "MENTOR", [deptA]);
    mentorB = await makeActor("mentorb", "MENTOR", [deptA]);
    hod = await makeActor("hod", "HOD_DEAN", [deptA]);
    hodOther = await makeActor("hodother", "HOD_DEAN", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    await grant("FACULTY", "VIEW");
    await grant("FACULTY", "CREATE");

    const mk = async (n: number, departmentId: string) =>
      (
        await createStudent(
          admin,
          createStudentSchema.parse({ name: `Student ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2024, accountStatus: "PENDING_ACTIVATION", departmentId }),
        )
      ).id;
    s1 = await mk(1, deptA);
    s2 = await mk(2, deptA);
    s3 = await mk(3, deptB);
    student = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
  });

  afterAll(async () => {
    for (const g of grantedPermissions) await prisma.rolePermission.deleteMany({ where: { role: g.role, moduleKey: "mentoring", action: g.action } });
    // Students cascade to every mentoring table.
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("assignments", () => {
    it("assigns one mentor to many students and ignores a repeat", async () => {
      const first = await assignMentor(admin, assignMentorSchema.parse({ studentIds: [s1, s2], mentorId: mentorA.userId, reason: "Initial allocation" }));
      expect(first).toEqual({ assigned: 2, reassigned: 0, unchanged: 0 });
      const again = await assignMentor(admin, assignMentorSchema.parse({ studentIds: [s1, s2], mentorId: mentorA.userId }));
      expect(again).toEqual({ assigned: 0, reassigned: 0, unchanged: 2 });
      expect(await prisma.mentorAssignment.count({ where: { studentId: { in: [s1, s2] }, endedAt: null } })).toBe(2);
    });

    it("refuses to move a student without explicit reassignment and a reason", async () => {
      await expect(assignMentor(admin, assignMentorSchema.parse({ studentIds: [s1], mentorId: mentorB.userId }))).rejects.toMatchObject({ status: 409 });
      await expect(assignMentor(admin, assignMentorSchema.parse({ studentIds: [s1], mentorId: mentorB.userId, reassign: true }))).rejects.toMatchObject({ status: 400 });
    });

    it("reassigns, keeping the previous assignment in history", async () => {
      await assignMentor(admin, assignMentorSchema.parse({ studentIds: [s2], mentorId: mentorB.userId, reassign: true, reason: "Workload balancing" }));
      const rows = await prisma.mentorAssignment.findMany({ where: { studentId: s2 }, orderBy: { assignedAt: "asc" } });
      expect(rows).toHaveLength(2);
      expect(rows[0]).toMatchObject({ mentorId: mentorA.userId, endReason: "Workload balancing", activeStudentId: null });
      expect(rows[0].endedAt).not.toBeNull();
      expect(rows[1]).toMatchObject({ mentorId: mentorB.userId, endedAt: null, activeStudentId: s2 });
    });

    it("enforces one active mentor per student at the database level", async () => {
      await expect(prisma.mentorAssignment.create({ data: { studentId: s1, mentorId: mentorB.userId, assignedById: admin.userId, activeStudentId: s1 } })).rejects.toMatchObject({ code: "P2002" });
    });

    it("only accepts active users holding the Mentor role, and only from administrators", async () => {
      await expect(assignMentor(admin, assignMentorSchema.parse({ studentIds: [s3], mentorId: faculty.userId }))).rejects.toMatchObject({ status: 400 });
      await expect(assignMentor(mentorA, assignMentorSchema.parse({ studentIds: [s3], mentorId: mentorA.userId }))).rejects.toMatchObject({ status: 403 });
      await expect(assignMentor(hod, assignMentorSchema.parse({ studentIds: [s3], mentorId: mentorA.userId }))).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("scope and sessions", () => {
    it("shows a mentor only the students assigned to them", async () => {
      const a = await listMentoringStudents(mentorA, { page: 1, pageSize: 50, attention: "all", sort: "name", order: "asc" });
      expect(a.items.map((r) => r.student.id)).toEqual([s1]);
      const b = await listMentoringStudents(mentorB, { page: 1, pageSize: 50, attention: "all", sort: "name", order: "asc" });
      expect(b.items.map((r) => r.student.id)).toEqual([s2]);
    });

    it("blocks mentors from other mentors' students, and students from everything", async () => {
      await expect(createSession(mentorA, sessionBody(s2))).rejects.toMatchObject({ status: 403 });
      await expect(getStudentMentoring(mentorA, s2)).rejects.toMatchObject({ status: 403 });
      await expect(getStudentMentoring(student, s1)).rejects.toMatchObject({ status: 403 });
      await expect(listSessions(student, { page: 1, pageSize: 10 })).rejects.toMatchObject({ status: 403 });
    });

    it("records a session with a linked follow-up and keeps confidential notes out of lists", async () => {
      const created = await createSession(mentorA, sessionBody(s1, { confidentialNotes: SECRET, nextFollowUpDate: inDays(7), nextSteps: "Revisit marks" }));
      expect(created.confidentialNotes).toBe(SECRET);
      const followUps = await prisma.followUp.findMany({ where: { sessionId: created.id } });
      expect(followUps).toHaveLength(1);
      const list = await listSessions(mentorA, { page: 1, pageSize: 10, studentId: s1 });
      expect(list.items[0].confidentialNotes).toBeNull();
      expect(JSON.stringify(list)).not.toContain(SECRET);
      const found = await listSessions(mentorA, { page: 1, pageSize: 10, q: SECRET });
      expect(found.total).toBe(0);
    });

    it("rejects future meeting dates and follow-ups before the meeting", async () => {
      await expect(createSession(mentorA, sessionBody(s1, { meetingDate: inDays(3) }))).rejects.toMatchObject({ status: 400 });
      await expect(createSession(mentorA, sessionBody(s1, { nextFollowUpDate: inDays(-2) }))).rejects.toMatchObject({ status: 400 });
    });

    it("keeps previous versions on edit and logs field names, not note content", async () => {
      const [{ id }] = (await listSessions(mentorA, { page: 1, pageSize: 10, studentId: s1 })).items;
      const updated = await updateSession(mentorA, id, { summary: "Revised summary", confidentialNotes: `${SECRET}-v2` });
      expect(updated.summary).toBe("Revised summary");
      const revisions = await listRevisions(mentorA, "SESSION", id);
      expect(revisions).toHaveLength(1);
      expect(revisions[0].snapshot.summary).toBe("Discussed semester plan");
      expect(revisions[0].snapshot.confidentialNotes).toBe(SECRET);
      const audit = await prisma.auditLog.findMany({ where: { targetId: s1, action: { startsWith: "MENTORING_" } } });
      expect(audit.length).toBeGreaterThan(0);
      expect(JSON.stringify(audit)).not.toContain("confidential-");
    });
  });

  describe("confidential notes", () => {
    it("hides confidential notes from HoD by default and reveals them only with MANAGE", async () => {
      const [{ id }] = (await listSessions(mentorA, { page: 1, pageSize: 10, studentId: s1 })).items;
      expect((await getSession(admin, id)).confidentialNotes).toContain(SECRET);
      expect((await getSession(mentorA, id)).confidentialNotes).toContain(SECRET);
      expect((await getSession(hod, id)).confidentialNotes).toBeNull();
      const profile = await getStudentMentoring(hod, s1);
      expect(profile.confidentialVisible).toBe(false);
      expect(JSON.stringify(profile)).not.toContain(SECRET);
      expect((await listRevisions(hod, "SESSION", id))[0].snapshot).not.toHaveProperty("confidentialNotes");

      await grant("HOD_DEAN", "MANAGE");
      expect((await getSession(hod, id)).confidentialNotes).toContain(SECRET);
      await expect(getSession(hodOther, id)).rejects.toMatchObject({ status: 403 });
    });

    it("audit-logs confidential access and refuses confidential writes from the uncleared", async () => {
      const [{ id }] = (await listSessions(mentorA, { page: 1, pageSize: 10, studentId: s1 })).items;
      await getSession(mentorA, id);
      expect(await prisma.auditLog.count({ where: { action: "MENTORING_CONFIDENTIAL_VIEWED", targetId: s1, actorLabel: mentorA.email } })).toBeGreaterThan(0);
      await expect(updateSession(hodOther, id, { summary: "x" })).rejects.toMatchObject({ status: 403 });
      await expect(updateSession(hod, id, { summary: "x" })).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("interventions", () => {
    let interventionId: string;

    it("creates an intervention with an event history and follow-up", async () => {
      const created = await createIntervention(mentorA, interventionInputSchema.parse({ studentId: s1, category: "ACADEMIC", reason: "Failing two subjects", description: "Needs structured support", priority: "HIGH", expectedFollowUpOn: inDays(5), confidentialNotes: SECRET }));
      interventionId = created.id;
      expect(created.status).toBe("OPEN");
      expect(created.responsible.id).toBe(mentorA.userId);
      const detail = await getIntervention(mentorA, interventionId);
      expect(detail.events.map((e) => e.type)).toEqual(["CREATED"]);
      expect(detail.followUps).toHaveLength(1);
    });

    it("moves through statuses, requiring notes to resolve and treating closed as final", async () => {
      await expect(changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "RESOLVED" }))).rejects.toMatchObject({ status: 400 });
      await expect(changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "OPEN" }))).rejects.toMatchObject({ status: 400 });
      await changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "IN_PROGRESS", note: "Tutoring arranged" }));
      const resolved = await changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "RESOLVED", resolutionNotes: "Passed retest" }));
      expect(resolved.resolvedAt).not.toBeNull();
      const detail = await getIntervention(mentorA, interventionId);
      expect(detail.events.map((e) => e.toStatus)).toEqual(["RESOLVED", "IN_PROGRESS", "OPEN"]);
      expect(detail.followUps.every((f) => f.status === "CANCELLED")).toBe(true);
      await changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "CLOSED" }));
      await expect(changeInterventionStatus(mentorA, interventionId, interventionStatusSchema.parse({ status: "OPEN" }))).rejects.toMatchObject({ status: 409 });
    });

    it("lets faculty refer a student in their department but see only their own referrals", async () => {
      await expect(createIntervention(faculty, interventionInputSchema.parse({ studentId: s3, category: "ACADEMIC", reason: "Other dept", description: "x" }))).rejects.toMatchObject({ status: 403 });
      await expect(createIntervention(faculty, interventionInputSchema.parse({ studentId: s2, category: "ACADEMIC", reason: "r", description: "d", confidentialNotes: "secret" }))).rejects.toMatchObject({ status: 403 });
      const referral = await createIntervention(faculty, interventionInputSchema.parse({ studentId: s2, category: "ATTENDANCE", reason: "Missing labs", description: "Absent for three weeks" }));
      expect(referral.responsible.id).toBe(mentorB.userId);
      const own = await listInterventions(faculty, { page: 1, pageSize: 20, scope: "all" });
      expect(own.items.map((i) => i.id)).toEqual([referral.id]);
      await expect(getIntervention(faculty, interventionId)).rejects.toMatchObject({ status: 403 });
      await expect(getStudentMentoring(faculty, s2)).rejects.toMatchObject({ status: 403 });
      await expect(changeInterventionStatus(faculty, referral.id, interventionStatusSchema.parse({ status: "IN_PROGRESS" }))).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("follow-ups and dashboard", () => {
    it("flags overdue follow-ups, completes with a next date and rejects a double completion", async () => {
      const overdue = await prisma.followUp.create({ data: { studentId: s1, dueDate: new Date(`${inDays(-4)}T00:00:00Z`), note: "Check attendance", assignedToId: mentorA.userId, createdById: mentorA.userId } });
      const open = await listFollowUps(mentorA, { page: 1, pageSize: 20, view: "open" });
      expect(open.items.find((f) => f.id === overdue.id)?.state).toBe("OVERDUE");
      expect((await listFollowUps(mentorA, { page: 1, pageSize: 20, view: "overdue" })).items.map((f) => f.id)).toContain(overdue.id);

      const done = await completeFollowUp(mentorA, overdue.id, followUpCompleteSchema.parse({ completionNotes: "Attendance improved", nextDueDate: inDays(14) }));
      expect(done.status).toBe("COMPLETED");
      await expect(completeFollowUp(mentorA, overdue.id, followUpCompleteSchema.parse({ completionNotes: "again" }))).rejects.toMatchObject({ status: 409 });
      const history = await listFollowUps(mentorA, { page: 1, pageSize: 20, view: "completed" });
      expect(history.items.map((f) => f.id)).toContain(overdue.id);
    });

    it("rejects links to another student's records and blocks other mentors", async () => {
      const [{ id: sessionId }] = (await listSessions(mentorA, { page: 1, pageSize: 5, studentId: s1 })).items;
      await expect(createFollowUp(mentorB, { studentId: s2, dueDate: new Date(`${inDays(2)}T00:00:00Z`), note: "x", sessionId })).rejects.toMatchObject({ status: 400 });
      await expect(createFollowUp(mentorA, { studentId: s2, dueDate: new Date(`${inDays(2)}T00:00:00Z`), note: "x" })).rejects.toMatchObject({ status: 403 });
      const f = await createFollowUp(mentorA, { studentId: s1, dueDate: new Date(`${inDays(2)}T00:00:00Z`), note: "Call", interventionId: undefined, sessionId });
      expect((await cancelFollowUp(mentorA, f.id, "No longer needed")).status).toBe("CANCELLED");
    });

    it("builds dashboard figures from the real records within the viewer's scope", async () => {
      await prisma.followUp.create({ data: { studentId: s1, dueDate: new Date(`${inDays(-1)}T00:00:00Z`), note: "Overdue check", assignedToId: mentorA.userId, createdById: mentorA.userId } });
      const dash = await getMentoringDashboard(mentorA, {});
      expect(dash.studentsInScope).toBe(1);
      expect(dash.studentsWithMentor).toBe(1);
      expect(dash.studentsWithoutMentor).toBe(0);
      expect(dash.totalSessions).toBeGreaterThanOrEqual(1);
      expect(dash.overdueFollowUps).toBeGreaterThanOrEqual(1);
      expect(dash.resolvedInterventions).toBe(1);

      const dept = await getMentoringDashboard(hod, {});
      expect(dept.studentsInScope).toBe(2);
      expect(dept.byDepartment).toHaveLength(1);
      expect(dept.byBatch[0].label).toBe("Batch 2024");

      const flagged = await listMentoringStudents(mentorA, { page: 1, pageSize: 10, attention: "needs", sort: "name", order: "asc" });
      expect(flagged.items[0].needsAttention).toBe(true);
    });

    it("ends an assignment, removes access for that mentor, and keeps the history", async () => {
      await endAssignments(admin, { studentIds: [s1], reason: "Mentor on leave" });
      await expect(createSession(mentorA, sessionBody(s1))).rejects.toMatchObject({ status: 403 });
      const profile = await getStudentMentoring(admin, s1);
      expect(profile.currentMentor).toBeNull();
      expect(profile.assignments).toHaveLength(1);
      expect(profile.sessionCount).toBeGreaterThan(0);
      expect(profile.timeline.some((t) => t.kind === "ASSIGNMENT_ENDED")).toBe(true);
      expect(JSON.stringify(profile.timeline)).not.toContain(SECRET);
      const unassigned = await getMentoringDashboard(admin, { departmentId: deptA });
      expect(unassigned.studentsWithoutMentor).toBe(1);
    });
  });
});
