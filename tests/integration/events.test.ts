import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  achievementCreateSchema,
  achievementSubmitSchema,
  achievementUpdateSchema,
  addParticipants,
  addParticipantsSchema,
  cancelEvent,
  createAchievement,
  createEvent,
  dashboardFilterSchema,
  eventInputSchema,
  eventUpdateSchema,
  getAchievement,
  getAchievementHistory,
  getDocumentUrl,
  getEvent,
  getEventsDashboard,
  getStudentEvents,
  listAchievements,
  listEvents,
  listParticipation,
  listVerificationQueue,
  removeDocument,
  resubmitAchievement,
  reviewAchievement,
  reviewSchema,
  submitAchievement,
  updateAchievement,
  updateEvent,
  uploadDocument,
} from "@/modules/events";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ev-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const today = () => new Date().toISOString().slice(0, 10);
const PDF = Buffer.from("%PDF-1.4 test certificate");

type RoleName = Actor["roles"][number];
type ModuleRole = "FACULTY" | "HOD_DEAN" | "MENTOR" | "STUDENT" | "EVENTS_COORDINATOR";
type ModuleAction = "VIEW" | "CREATE" | "EDIT" | "DELETE" | "APPROVE" | "MANAGE";

async function makeActor(name: string, role: RoleName, departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

describe.skipIf(!configured)("events & achievements (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let faculty: Actor;
  let hod: Actor;
  let hodOther: Actor;
  let mentor: Actor;
  let student1: Actor;
  let student2: Actor;
  let s1: string;
  let s2: string;
  let s3: string;
  let deptA: string;
  let deptB: string;
  let eventId: string;
  // Module permissions this test sets up or removes, restored afterwards.
  const added: { role: ModuleRole; action: ModuleAction }[] = [];
  const removed: { role: ModuleRole; action: ModuleAction }[] = [];

  async function setModule(role: ModuleRole, action: ModuleAction, on: boolean) {
    const where = { role, moduleKey: "events", action };
    const exists = (await prisma.rolePermission.count({ where })) > 0;
    if (on && !exists) {
      await prisma.rolePermission.create({ data: where });
      added.push({ role, action });
    } else if (!on && exists) {
      await prisma.rolePermission.deleteMany({ where });
      removed.push({ role, action });
    }
  }

  const submitBody = (extra: object = {}) =>
    achievementSubmitSchema.parse({ title: "Smart India Hackathon winner", category: "HACKATHON", achievementDate: today(), level: "NATIONAL", position: "First", organizer: "Ministry", ...extra });

  const review = (decision: "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "START_REVIEW", remarks?: string) => reviewSchema.parse({ decision, remarks });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "EVENTS_COORDINATOR");
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    hod = await makeActor("hod", "HOD_DEAN", [deptA]);
    hodOther = await makeActor("hodother", "HOD_DEAN", [deptB]);
    mentor = await makeActor("mentor", "MENTOR", [deptA]);

    // Faculty may record but not verify; the HoD verifies explicitly; students submit; the mentor may browse.
    await setModule("FACULTY", "VIEW", true);
    await setModule("FACULTY", "CREATE", true);
    await setModule("FACULTY", "EDIT", true);
    await setModule("FACULTY", "APPROVE", false);
    await setModule("HOD_DEAN", "VIEW", true);
    await setModule("HOD_DEAN", "APPROVE", true);
    await setModule("MENTOR", "VIEW", true);
    await setModule("STUDENT", "VIEW", true);
    await setModule("STUDENT", "CREATE", true);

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
    student1 = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
    student2 = { userId: s2, name: "Student 2", roles: ["STUDENT"], studentId: s2 };
    await prisma.mentorAssignment.create({ data: { studentId: s1, mentorId: mentor.userId, assignedById: admin.userId, activeStudentId: s1 } });
  });

  afterAll(async () => {
    for (const a of added) await prisma.rolePermission.deleteMany({ where: { role: a.role, moduleKey: "events", action: a.action } });
    for (const r of removed) await prisma.rolePermission.createMany({ data: [{ role: r.role, moduleKey: "events", action: r.action }], skipDuplicates: true });
    await prisma.event.deleteMany({ where: { organizer: { contains: tag } } });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("events", () => {
    const body = (extra: object = {}) => eventInputSchema.parse({ name: `${tag} Hack Fest`, category: "HACKATHON", organizer: `${tag} Club`, startDate: today(), endDate: today(), venue: "Main hall", ...extra });

    it("lets the coordinator create and manage events, and derives status from the dates", async () => {
      const created = await createEvent(coordinator, body());
      eventId = created.id;
      expect(created.status).toBe("ONGOING");
      const future = await createEvent(admin, body({ name: `${tag} Later`, startDate: "2999-01-01", endDate: "2999-01-02" }));
      expect(future.status).toBe("UPCOMING");
      const past = await createEvent(admin, body({ name: `${tag} Earlier`, startDate: "2020-01-01", endDate: "2020-01-02" }));
      expect(past.status).toBe("COMPLETED");
      const edited = await updateEvent(coordinator, eventId, eventUpdateSchema.parse({ venue: "Auditorium" }));
      expect(edited.venue).toBe("Auditorium");
      expect((await listEvents(coordinator, { page: 1, pageSize: 20, q: tag })).total).toBe(3);
      expect((await listEvents(coordinator, { page: 1, pageSize: 20, q: tag, status: "UPCOMING" })).items.map((e) => e.id)).toEqual([future.id]);
    });

    it("rejects an end date before the start date", () => {
      expect(() => body({ startDate: "2025-02-02", endDate: "2025-02-01" })).toThrow();
    });

    it("refuses event management to faculty, mentors and students, even where they can browse", async () => {
      await expect(createEvent(faculty, body())).rejects.toMatchObject({ status: 403 });
      await expect(createEvent(student1, body())).rejects.toMatchObject({ status: 403 });
      await expect(updateEvent(faculty, eventId, eventUpdateSchema.parse({ venue: "x" }))).rejects.toMatchObject({ status: 403 });
      expect((await getEvent(student1, eventId)).name).toContain(tag);
    });
  });

  describe("participation", () => {
    it("adds several students to one event without recreating it, and reports repeats", async () => {
      const first = await addParticipants(coordinator, addParticipantsSchema.parse({ eventId, studentIds: [s1, s2, s3], role: "TEAM_MEMBER", teamName: "Byte Force", teamMembers: ["Student 1", "Student 2"], position: "1st" }));
      expect(first).toMatchObject({ added: 3, alreadyRecorded: [] });
      const again = await addParticipants(coordinator, addParticipantsSchema.parse({ eventId, studentIds: [s1, s2], role: "TEAM_MEMBER" }));
      expect(again.added).toBe(0);
      expect(again.alreadyRecorded).toHaveLength(2);
      expect(await prisma.eventParticipation.count({ where: { eventId } })).toBe(3);
    });

    it("rejects roles the event does not accept and team details on non-team roles", async () => {
      const solo = await createEvent(admin, eventInputSchema.parse({ name: `${tag} Solo`, category: "SPORTS", organizer: `${tag} Sports`, startDate: today(), endDate: today(), participationMode: "INDIVIDUAL" }));
      await expect(addParticipants(admin, addParticipantsSchema.parse({ eventId: solo.id, studentIds: [s1], role: "TEAM_MEMBER" }))).rejects.toMatchObject({ status: 400 });
      await expect(addParticipants(admin, addParticipantsSchema.parse({ eventId: solo.id, studentIds: [s1], role: "VOLUNTEER", teamName: "X" }))).rejects.toMatchObject({ status: 400 });
    });

    it("keeps faculty inside their department, all-or-nothing", async () => {
      const second = await createEvent(coordinator, eventInputSchema.parse({ name: `${tag} Workshop`, category: "WORKSHOP_SEMINAR", organizer: `${tag} Dept`, startDate: today(), endDate: today() }));
      await expect(addParticipants(faculty, addParticipantsSchema.parse({ eventId: second.id, studentIds: [s1, s3], role: "INDIVIDUAL" }))).rejects.toMatchObject({ status: 403 });
      expect(await prisma.eventParticipation.count({ where: { eventId: second.id } })).toBe(0);
      expect((await addParticipants(faculty, addParticipantsSchema.parse({ eventId: second.id, studentIds: [s1, s2], role: "INDIVIDUAL" }))).added).toBe(2);
    });

    it("blocks students and unassigned mentors from recording or reading others' participation", async () => {
      await expect(addParticipants(student1, addParticipantsSchema.parse({ eventId, studentIds: [s1], role: "INDIVIDUAL" }))).rejects.toMatchObject({ status: 403 });
      const own = await listParticipation(student1, { page: 1, pageSize: 50 });
      expect(own.items.every((p) => p.student.id === s1)).toBe(true);
      expect(own.total).toBeGreaterThanOrEqual(2);
      const m = await listParticipation(mentor, { page: 1, pageSize: 50 });
      expect(m.items.every((p) => p.student.id === s1)).toBe(true);
      await expect(listParticipation(mentor, { page: 1, pageSize: 50, studentId: s2 })).rejects.toMatchObject({ status: 403 });
    });

    it("does not allow participation in a cancelled event", async () => {
      const gone = await createEvent(admin, eventInputSchema.parse({ name: `${tag} Cancelled`, category: "CULTURAL", organizer: `${tag} Culture`, startDate: today(), endDate: today() }));
      const cancelled = await cancelEvent(admin, gone.id, "Venue unavailable");
      expect(cancelled.status).toBe("CANCELLED");
      await expect(addParticipants(admin, addParticipantsSchema.parse({ eventId: gone.id, studentIds: [s1], role: "INDIVIDUAL" }))).rejects.toMatchObject({ status: 400 });
    });
  });

  describe("student submissions and verification", () => {
    let achievementId: string;

    it("starts a student submission as pending and never lets the student decide on it", async () => {
      const a = await submitAchievement(student1, submitBody());
      achievementId = a.id;
      expect(a).toMatchObject({ status: "PENDING_VERIFICATION", source: "STUDENT", canReview: false });
      await expect(reviewAchievement(student1, a.id, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
      await expect(reviewAchievement(student2, a.id, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
      expect((await prisma.achievement.findUniqueOrThrow({ where: { id: a.id } })).status).toBe("PENDING_VERIFICATION");
    });

    it("ignores a studentId in a student's submission and refuses staff-only creation to students", async () => {
      const raw = { title: "Spoofed", category: "OTHER", achievementDate: today(), level: "INSTITUTIONAL" };
      expect(achievementSubmitSchema.parse({ ...raw, studentId: s2 })).not.toHaveProperty("studentId");
      await expect(createAchievement(student1, achievementCreateSchema.parse({ ...raw, studentId: s1 }))).rejects.toMatchObject({ status: 403 });
    });

    it("hides unverified records from other students, mentors and out-of-scope staff", async () => {
      await expect(getAchievement(student2, achievementId)).rejects.toMatchObject({ status: 403 });
      await expect(getAchievement(mentor, achievementId)).rejects.toMatchObject({ status: 404 });
      await expect(getAchievement(hodOther, achievementId)).rejects.toMatchObject({ status: 403 });
      expect((await listAchievements(mentor, { page: 1, pageSize: 50 })).items.map((a) => a.id)).not.toContain(achievementId);
      expect((await listAchievements(student1, { page: 1, pageSize: 50 })).items.map((a) => a.id)).toContain(achievementId);
      // Grants that reach every student see unverified records too; they must not fall back to approved-only.
      for (const actor of [admin, coordinator]) expect((await listAchievements(actor, { page: 1, pageSize: 50 })).items.map((a) => a.id)).toContain(achievementId);
    });

    it("keeps the queue to reviewers within their scope, and out of reach of faculty without the approve action", async () => {
      expect((await listVerificationQueue(hod, { page: 1, pageSize: 50, view: "open" })).items.map((a) => a.id)).toContain(achievementId);
      expect((await listVerificationQueue(hodOther, { page: 1, pageSize: 50, view: "open" })).items.map((a) => a.id)).not.toContain(achievementId);
      await expect(listVerificationQueue(faculty, { page: 1, pageSize: 50, view: "open" })).rejects.toMatchObject({ status: 403 });
      await expect(listVerificationQueue(student1, { page: 1, pageSize: 50, view: "open" })).rejects.toMatchObject({ status: 403 });
      await expect(reviewAchievement(hodOther, achievementId, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
      await expect(reviewAchievement(faculty, achievementId, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
    });

    it("requires a reason to reject or request corrections", () => {
      expect(() => review("REJECT")).toThrow();
      expect(() => review("REQUEST_CORRECTION", "ok")).toThrow();
      expect(() => review("APPROVE")).not.toThrow();
    });

    it("runs a correction round: request, edit/resubmit, approve — with the full history", async () => {
      expect((await reviewAchievement(hod, achievementId, review("START_REVIEW"))).status).toBe("UNDER_REVIEW");
      // Under review: the student cannot change the record.
      await expect(updateAchievement(student1, achievementId, achievementUpdateSchema.parse({ title: "Changed" }))).rejects.toMatchObject({ status: 400 });
      const corrected = await reviewAchievement(hod, achievementId, review("REQUEST_CORRECTION", "Please add the certificate"));
      expect(corrected).toMatchObject({ status: "CORRECTION_REQUESTED", reviewRemarks: "Please add the certificate" });
      expect((await getAchievement(student1, achievementId)).reviewRemarks).toBe("Please add the certificate");

      const edited = await updateAchievement(student1, achievementId, achievementUpdateSchema.parse({ description: "Won the national finals" }));
      expect(edited).toMatchObject({ status: "PENDING_VERIFICATION", version: 2 });

      const approved = await reviewAchievement(hod, achievementId, review("APPROVE", "Verified against the certificate"));
      expect(approved.status).toBe("APPROVED");

      const history = await getAchievementHistory(hod, achievementId);
      expect(history.events.map((e) => [e.action, e.fromStatus, e.toStatus])).toEqual([
        ["SUBMITTED", null, "PENDING_VERIFICATION"],
        ["REVIEW_STARTED", "PENDING_VERIFICATION", "UNDER_REVIEW"],
        ["CORRECTION_REQUESTED", "UNDER_REVIEW", "CORRECTION_REQUESTED"],
        ["RESUBMITTED", "CORRECTION_REQUESTED", "PENDING_VERIFICATION"],
        ["APPROVED", "PENDING_VERIFICATION", "APPROVED"],
      ]);
      expect(history.events[2]).toMatchObject({ remarks: "Please add the certificate", actor: { id: hod.userId } });
      expect(history.revisions).toHaveLength(1);
      expect(history.revisions[0].snapshot).toMatchObject({ title: "Smart India Hackathon winner" });
    });

    it("refuses a second decision on a closed record", async () => {
      await expect(reviewAchievement(hod, achievementId, review("REJECT", "Changed my mind"))).rejects.toMatchObject({ status: 409 });
    });

    it("sends an edited approved record back for review instead of changing it silently", async () => {
      const reopened = await updateAchievement(student1, achievementId, achievementUpdateSchema.parse({ position: "Second" }));
      expect(reopened.status).toBe("PENDING_VERIFICATION");
      const log = await prisma.achievementVerificationEvent.findFirstOrThrow({ where: { achievementId }, orderBy: { createdAt: "desc" } });
      expect(log).toMatchObject({ action: "REOPENED", fromStatus: "APPROVED", toStatus: "PENDING_VERIFICATION" });
      const view = await getStudentEvents(hod, s1);
      expect(view.timeline.filter((t) => t.kind === "ACHIEVEMENT")).toHaveLength(0);
      expect(view.summary.pendingVerification).toBe(1);
      await reviewAchievement(hod, achievementId, review("APPROVE"));
    });

    it("prevents a reviewer from deciding on a record they created or last edited", async () => {
      const staff = await createAchievement(faculty, achievementCreateSchema.parse({ studentId: s2, title: `${tag} Leadership award`, category: "LEADERSHIP", achievementDate: today(), level: "INSTITUTIONAL", awardDetails: "Best class representative" }));
      // Faculty hold no approve action here, so the record waits for another reviewer.
      expect(staff).toMatchObject({ status: "PENDING_VERIFICATION", source: "STAFF" });
      await expect(reviewAchievement(faculty, staff.id, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
      const edited = await updateAchievement(coordinator, staff.id, achievementUpdateSchema.parse({ position: "Winner" }));
      expect(edited.status).toBe("PENDING_VERIFICATION");
      await expect(reviewAchievement(coordinator, staff.id, review("APPROVE"))).rejects.toMatchObject({ status: 403 });
      expect((await reviewAchievement(hod, staff.id, review("APPROVE"))).status).toBe("APPROVED");
    });

    it("lets a coordinator's own record be approved on creation, and says so in its history", async () => {
      const rec = await createAchievement(coordinator, achievementCreateSchema.parse({ studentId: s1, title: `${tag} Inter-college cup`, category: "SPORTS", achievementDate: today(), level: "INTER_COLLEGE" }));
      expect(rec.status).toBe("APPROVED");
      const log = await prisma.achievementVerificationEvent.findMany({ where: { achievementId: rec.id } });
      expect(log).toHaveLength(1);
      expect(log[0]).toMatchObject({ action: "CREATED_BY_STAFF", toStatus: "APPROVED", actorId: coordinator.userId });
    });

    it("rejects a record with a reason and keeps it out of the profile", async () => {
      const bad = await submitAchievement(student2, submitBody({ title: `${tag} Dubious claim` }));
      const rejected = await reviewAchievement(hod, bad.id, review("REJECT", "No evidence provided"));
      expect(rejected).toMatchObject({ status: "REJECTED", reviewRemarks: "No evidence provided" });
      await expect(updateAchievement(student2, bad.id, achievementUpdateSchema.parse({ title: "Retry" }))).rejects.toMatchObject({ status: 400 });
      expect((await getStudentEvents(hod, s2)).achievements.map((a) => a.id)).not.toContain(bad.id);
      expect((await getStudentEvents(hod, s2, { status: "REJECTED" })).achievements.map((a) => a.id)).toContain(bad.id);
    });

    it("resubmits a correction-requested record without changing its fields", async () => {
      const a = await submitAchievement(student2, submitBody({ title: `${tag} Needs certificate` }));
      await reviewAchievement(hod, a.id, review("REQUEST_CORRECTION", "Attach the certificate"));
      await expect(resubmitAchievement(student1, a.id)).rejects.toMatchObject({ status: 403 });
      expect((await resubmitAchievement(student2, a.id)).status).toBe("PENDING_VERIFICATION");
      await expect(resubmitAchievement(student2, a.id)).rejects.toMatchObject({ status: 400 });
    });
  });

  describe("documents", () => {
    let achievementId: string;
    let documentId: string;

    it("stores a certificate for the owner and rejects wrong, oversized and mislabelled files", async () => {
      achievementId = (await submitAchievement(student1, submitBody({ title: `${tag} With certificate` }))).id;
      const doc = await uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "CERTIFICATE", { bytes: PDF, contentType: "application/pdf", fileName: "../../certificate.pdf" });
      documentId = doc.id;
      expect(doc).toMatchObject({ kind: "CERTIFICATE", fileName: "certificate.pdf", size: PDF.length });
      const stored = await prisma.eventDocument.findUniqueOrThrow({ where: { id: documentId } });
      expect(stored.storageKey).toBe(`achievements/${s1}/${documentId}.pdf`);

      await expect(uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "OTHER", { bytes: Buffer.from("MZ not a pdf"), contentType: "application/pdf", fileName: "a.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "OTHER", { bytes: Buffer.from("<html>"), contentType: "text/html", fileName: "a.html" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "OTHER", { bytes: Buffer.concat([PDF, Buffer.alloc(5 * 1024 * 1024)]), contentType: "application/pdf", fileName: "big.pdf" })).rejects.toMatchObject({ status: 400 });
    });

    it("blocks other students and out-of-scope staff, and audit-logs reviewer access", async () => {
      await expect(uploadDocument(student2, { type: "ACHIEVEMENT", id: achievementId }, "OTHER", { bytes: PDF, contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(student2, documentId)).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(hodOther, documentId)).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(mentor, documentId)).rejects.toMatchObject({ status: 403 });

      const own = await getDocumentUrl(student1, documentId);
      expect((await fetch(own)).status).toBe(200);
      expect(await prisma.auditLog.count({ where: { action: "EVENT_DOCUMENT_VIEWED", actorId: student1.userId } })).toBe(0);

      const url = await getDocumentUrl(hod, documentId);
      const res = await fetch(url);
      expect(res.status).toBe(200);
      expect(Buffer.from(await res.arrayBuffer()).equals(PDF)).toBe(true);
      expect((await fetch(url.split("?")[0])).status).toBe(403);
      expect(await prisma.auditLog.count({ where: { action: "EVENT_DOCUMENT_VIEWED", actorId: hod.userId, targetId: achievementId } })).toBe(1);
    });

    it("freezes documents while under review and reopens approved records when they change", async () => {
      await reviewAchievement(hod, achievementId, review("START_REVIEW"));
      await expect(uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "OTHER", { bytes: PDF, contentType: "application/pdf", fileName: "late.pdf" })).rejects.toMatchObject({ status: 400 });
      await reviewAchievement(hod, achievementId, review("APPROVE"));
      const extra = await uploadDocument(student1, { type: "ACHIEVEMENT", id: achievementId }, "AWARD_DOCUMENT", { bytes: PDF, contentType: "application/pdf", fileName: "award.pdf" });
      expect((await prisma.achievement.findUniqueOrThrow({ where: { id: achievementId } })).status).toBe("PENDING_VERIFICATION");
      expect(extra.kind).toBe("AWARD_DOCUMENT");
    });

    it("retires a removed document but keeps it in the history", async () => {
      await removeDocument(student1, documentId);
      const view = await getAchievement(student1, achievementId);
      const doc = view.documents.find((d) => d.id === documentId);
      expect(doc?.removedAt).not.toBeNull();
      expect(view.documentCount).toBe(1);
      expect((await prisma.eventDocument.count({ where: { id: documentId } }))).toBe(1);
    });
  });

  describe("profile and dashboard", () => {
    it("shows only approved records on the profile, with the pending count limited to authorized users", async () => {
      const staff = await getStudentEvents(coordinator, s1);
      expect(staff.timeline.every((t) => t.status === "APPROVED")).toBe(true);
      expect(staff.summary.totalAchievements).toBeGreaterThanOrEqual(1);
      expect(staff.summary.pendingVerification).not.toBeNull();
      expect(staff.summary.eventsParticipated).toBeGreaterThanOrEqual(2);
      const mentorView = await getStudentEvents(mentor, s1);
      expect(mentorView.summary.pendingVerification).toBeNull();
      expect(mentorView.seesUnverified).toBe(false);
      expect((await getStudentEvents(mentor, s1, { status: "PENDING_VERIFICATION" })).timeline.every((t) => t.status === "APPROVED")).toBe(true);
      await expect(getStudentEvents(mentor, s2)).rejects.toMatchObject({ status: 403 });
      await expect(getStudentEvents(student2, s1)).rejects.toMatchObject({ status: 403 });
    });

    it("filters the profile by achievement category and level", async () => {
      const sports = await getStudentEvents(coordinator, s1, { category: "SPORTS" });
      expect(sports.achievements.every((a) => a.category === "SPORTS")).toBe(true);
      expect(sports.achievements.length).toBeGreaterThanOrEqual(1);
      expect((await getStudentEvents(coordinator, s1, { level: "INTERNATIONAL" })).achievements).toHaveLength(0);
    });

    it("derives dashboard figures from the records and keeps them inside the viewer's scope", async () => {
      const filter = dashboardFilterSchema.parse({ departmentId: deptA });
      const dash = await getEventsDashboard(coordinator, filter);
      const approved = await prisma.achievement.count({ where: { status: "APPROVED", student: { user: { profile: { departmentId: deptA } } } } });
      const participations = await prisma.eventParticipation.count({ where: { student: { user: { profile: { departmentId: deptA } } } } });
      const pending = await prisma.achievement.count({ where: { status: { in: ["PENDING_VERIFICATION", "UNDER_REVIEW"] }, student: { user: { profile: { departmentId: deptA } } } } });
      expect(dash.verifiedAchievements).toBe(approved);
      expect(dash.participationRecords).toBe(participations);
      expect(dash.pendingVerifications).toBe(pending);
      expect(dash.byCategory.reduce((n, c) => n + c.count, 0)).toBe(approved);
      expect(dash.byDepartment.map((d) => d.label)).toEqual([`${tag} A`]);
      expect(dash.topStudents.every((t) => t.verifiedAchievements > 0)).toBe(true);

      const hodDash = await getEventsDashboard(hod, dashboardFilterSchema.parse({}));
      expect(hodDash.scopeLabel).toBe("Your department");
      expect(hodDash.byDepartment.every((d) => d.label === `${tag} A`)).toBe(true);
      const other = await getEventsDashboard(hodOther, dashboardFilterSchema.parse({}));
      expect(other.verifiedAchievements).toBe(0);
      expect(other.participationRecords).toBe(1);

      expect((await getEventsDashboard(mentor, dashboardFilterSchema.parse({}))).pendingVerifications).toBeNull();
      await expect(getEventsDashboard(student1, dashboardFilterSchema.parse({}))).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("audit", () => {
    it("records events, participation, submission, decisions and document access", async () => {
      const actions = (await prisma.auditLog.findMany({ where: { targetType: "EVENTS", actorId: { in: [admin, coordinator, faculty, hod, student1, student2].map((a) => a.userId) } }, select: { action: true } })).map((r) => r.action);
      for (const a of ["EVENT_CREATED", "EVENT_UPDATED", "EVENT_CANCELLED", "PARTICIPATION_ADDED", "ACHIEVEMENT_SUBMITTED", "ACHIEVEMENT_CREATED", "ACHIEVEMENT_APPROVED", "ACHIEVEMENT_REJECTED", "ACHIEVEMENT_CORRECTION_REQUESTED", "EVENT_DOCUMENT_UPLOADED", "EVENT_DOCUMENT_REMOVED", "EVENT_DOCUMENT_VIEWED"]) {
        expect(actions).toContain(a);
      }
    });
  });
});
