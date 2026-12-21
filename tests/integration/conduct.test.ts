import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  actionSchema,
  addNote,
  assignReviewer,
  caseCreateSchema,
  caseListSchema,
  closeCase,
  communicateDecision,
  communicateSchema,
  decisionSchema,
  getCase,
  getCaseHistory,
  getConductOverview,
  getDocumentUrl,
  getMyCase,
  listCases,
  listEligibleReviewers,
  listMyCases,
  markReadyForDecision,
  noteSchema,
  overviewFilterSchema,
  recordAction,
  recordDecision,
  removeDocument,
  reportIncident,
  requestResponse,
  responseRequestSchema,
  responseSchema,
  startReview,
  submitResponse,
  updateReport,
  uploadDocument,
  createConductCategory,
  categorySchema,
} from "@/modules/conduct";
import { getStudentProfile, getStudentTimeline, listStudents, studentListQuerySchema, createStudent, createStudentSchema } from "@/modules/students";
import { getStudentRecognition } from "@/modules/recognition";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `cd-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const PDF = Buffer.from("%PDF-1.4 evidence");
const pdf = (name = "evidence.pdf") => ({ bytes: PDF, contentType: "application/pdf", fileName: name });
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

type RoleName = Actor["roles"][number];

async function makeActor(name: string, role: RoleName, departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

const SECRET_DESCRIPTION = `${tag} copied answers from a neighbour during the quiz`;
const SECRET_NOTE = `${tag} witness statement seems unreliable`;

describe.skipIf(!configured)("conduct records (database)", () => {
  let admin: Actor;
  let hod: Actor;
  let hodOther: Actor;
  let reporter: Actor;
  let faculty: Actor;
  let mentor: Actor;
  let student1: Actor;
  let student2: Actor;
  let s1: string;
  let s2: string;
  let deptA: string;
  let deptB: string;
  let categoryId: string;
  let caseId: string;
  let caseNumber: string;
  let evidenceId: string;
  let sharedEvidenceId: string;

  const report = (actor: Actor, studentId: string, extra: object = {}) =>
    reportIncident(actor, caseCreateSchema.parse({ studentId, categoryId, title: `${tag} quiz incident`, description: SECRET_DESCRIPTION, incidentDate: day(-3), ...extra }));
  const list = (actor: Actor, extra: object = {}) => listCases(actor, caseListSchema.parse({ q: tag, ...extra }));

  beforeAll(async () => {
    await ensureRegistry();
    categoryId = (await prisma.conductCategory.findFirstOrThrow({ where: { isActive: true }, orderBy: { sortOrder: "asc" } })).id;
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    hod = await makeActor("hod", "HOD_DEAN", [deptA]);
    hodOther = await makeActor("hodother", "HOD_DEAN", [deptB]);
    reporter = await makeActor("reporter", "FACULTY", [deptA]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    mentor = await makeActor("mentor", "MENTOR", [deptA]);
    const mk = async (n: number) =>
      (
        await createStudent(
          admin,
          createStudentSchema.parse({ name: `Student ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2022, accountStatus: "PENDING_ACTIVATION", departmentId: deptA }),
        )
      ).id;
    s1 = await mk(1);
    s2 = await mk(2);
    student1 = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
    student2 = { userId: s2, name: "Student 2", roles: ["STUDENT"], studentId: s2 };
  });

  afterAll(async () => {
    const docs = await prisma.conductDocument.findMany({ where: { case: { title: { contains: tag } } }, select: { storageKey: true } });
    const ids = (await prisma.conductCase.findMany({ where: { title: { contains: tag } }, select: { id: true } })).map((c) => c.id);
    const { storage } = await import("@/lib/storage");
    await Promise.all(docs.map((d) => storage.delete("conduct-documents", d.storageKey).catch(() => undefined)));
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetId: { in: ids } }, { targetLabel: { contains: tag } }] } });
    await prisma.conductCategory.deleteMany({ where: { code: { startsWith: tag.toUpperCase().replace(/-/g, "_") } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("reporting an incident", () => {
    it("records an allegation: reported, no finding, no decision, nothing for the student", async () => {
      const created = await report(reporter, s1);
      caseId = created.id;
      caseNumber = created.caseNumber;
      expect(caseNumber).toMatch(/^CND-\d{4}-[A-Z0-9]{6}$/);
      expect(created).toMatchObject({ status: "REPORTED", finding: null, level: "REPORTER" });
      expect(created.decisions).toEqual([]);
      expect(await prisma.conductDecision.count({ where: { caseId } })).toBe(0);
      expect(await prisma.conductResponseRequest.count({ where: { caseId } })).toBe(0);
      expect(await listMyCases(student1)).toEqual([]);
    });

    it("validates the student and the category", async () => {
      await expect(report(reporter, randomUUID())).rejects.toMatchObject({ status: 400 });
      await expect(report(reporter, s1, { categoryId: randomUUID() })).rejects.toMatchObject({ status: 400 });
      expect(() => caseCreateSchema.parse({ categoryId, title: "x", description: "too short", incidentDate: day(-1), studentId: s1 })).toThrow();
      expect(() => caseCreateSchema.parse({ studentId: s1, categoryId, title: "x", description: "long enough description", incidentDate: day(5) })).toThrow();
    });

    it("only staff who hold the report grant over the student can report", async () => {
      await expect(report(mentor, s1)).rejects.toMatchObject({ status: 403 });
      await expect(report(student2, s1)).rejects.toMatchObject({ status: 403 });
      await expect(report(await makeActor("facother", "FACULTY", [deptB]), s1)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("confidentiality", () => {
    it("shows the reporter their own report only, without the review", async () => {
      const mine = await list(reporter);
      expect(mine.items.map((c) => c.id)).toEqual([caseId]);
      expect(mine.items[0]).toMatchObject({ level: "REPORTER", finding: null });
      const detail = await getCase(reporter, caseId);
      expect(detail.permissions).toMatchObject({ review: false, decide: false, assign: false });
      expect([detail.notes, detail.requests, detail.responses, detail.decisions, detail.actions]).toEqual([[], [], [], [], []]);
      await expect(getCaseHistory(reporter, caseId)).rejects.toMatchObject({ status: 403 });
    });

    it("denies unrelated faculty, mentors, other departments and students on direct calls", async () => {
      for (const actor of [faculty, mentor, hodOther, student1, student2]) {
        await expect(getCase(actor, caseId), actor.name).rejects.toMatchObject({ status: 403 });
        await expect(getCaseHistory(actor, caseId), actor.name).rejects.toMatchObject({ status: 403 });
        await expect(startReview(actor, caseId), actor.name).rejects.toMatchObject({ status: 403 });
      }
      for (const actor of [faculty, hodOther]) expect((await list(actor)).items).toEqual([]);
      // A grant that reaches every student (Administrator) lists every case, not none.
      expect((await list(admin)).items.map((c) => c.id)).toContain(caseId);
      expect((await list(hod)).items.map((c) => c.id)).toContain(caseId);
      await expect(list(mentor)).rejects.toMatchObject({ status: 403 });
      await expect(list(student1)).rejects.toMatchObject({ status: 403 });
      await expect(getConductOverview(faculty, overviewFilterSchema.parse({}))).rejects.toMatchObject({ status: 403 });
      await expect(getConductOverview(student1, overviewFilterSchema.parse({}))).rejects.toMatchObject({ status: 403 });
      await expect(getMyCase(student1, caseId)).rejects.toMatchObject({ status: 404 });
    });

    it("lets the department HoD and the administrator read the case, and audits it", async () => {
      expect((await getCase(hod, caseId)).level).toBe("FULL");
      expect((await getCase(admin, caseId)).level).toBe("FULL");
      const views = await prisma.auditLog.findMany({ where: { action: "CONDUCT_CASE_VIEWED", targetId: caseId } });
      expect(views.some((v) => v.actorId === hod.userId)).toBe(true);
      expect(views.some((v) => v.actorId === admin.userId)).toBe(true);
    });

    it("never writes allegation text, names or notes into the audit log", async () => {
      const entries = await prisma.auditLog.findMany({ where: { targetId: caseId } });
      expect(entries.length).toBeGreaterThan(0);
      for (const e of entries) {
        const blob = JSON.stringify([e.summary, e.targetLabel, e.changes]);
        expect(blob).not.toContain(SECRET_DESCRIPTION);
        expect(blob).not.toContain("Student 1");
      }
    });
  });

  describe("review", () => {
    it("starts the review (HoD), recording the reviewer; the reporter cannot", async () => {
      await expect(startReview(reporter, caseId)).rejects.toMatchObject({ status: 403 });
      const reviewing = await startReview(hod, caseId);
      expect(reviewing).toMatchObject({ status: "UNDER_REVIEW", finding: null });
      expect(reviewing.reviewer?.id).toBe(hod.userId);
      await expect(startReview(hod, caseId)).rejects.toMatchObject({ status: 409 });
    });

    it("edits the report with history until a response is requested", async () => {
      const edited = await updateReport(hod, caseId, { title: `${tag} quiz incident (edited)` });
      expect(edited.title).toContain("(edited)");
      const history = await getCaseHistory(hod, caseId);
      expect(history.map((h) => h.action)).toEqual(expect.arrayContaining(["REPORTED", "REVIEW_STARTED", "EDITED"]));
      expect(history.find((h) => h.action === "EDITED")?.details).toMatchObject({ title: { to: `${tag} quiz incident (edited)` } });
      await updateReport(hod, caseId, { title: `${tag} quiz incident` });
    });

    it("keeps internal notes away from everyone else", async () => {
      await addNote(hod, caseId, noteSchema.parse({ kind: "REVIEW", body: SECRET_NOTE }));
      const detail = await getCase(admin, caseId);
      expect(detail.notes.map((n) => n.body)).toContain(SECRET_NOTE);
      expect((await getCase(reporter, caseId)).notes).toEqual([]);
    });

    it("assigns a reviewing authority who then reaches only this case", async () => {
      const eligible = await listEligibleReviewers(hod, caseId);
      expect(eligible.map((r) => r.id)).toContain(faculty.userId);
      expect(eligible.map((r) => r.id)).not.toContain(mentor.userId);
      expect(eligible.map((r) => r.id)).not.toContain(s1);
      await expect(assignReviewer(hod, caseId, { reviewerId: mentor.userId })).rejects.toMatchObject({ status: 400 });
      await assignReviewer(hod, caseId, { reviewerId: faculty.userId });
      expect((await getCase(faculty, caseId)).level).toBe("FULL");
      // Module EDIT is not part of the Faculty preset, so access by assignment is read-only.
      await expect(addNote(faculty, caseId, noteSchema.parse({ body: "note" }))).rejects.toMatchObject({ status: 403 });
      const other = await report(reporter, s2, { title: `${tag} unassigned` });
      await expect(getCase(faculty, other.id)).rejects.toMatchObject({ status: 403 });
      await assignReviewer(hod, caseId, { reviewerId: hod.userId });
    });
  });

  describe("evidence and documents", () => {
    it("validates type, size and signature, and keeps evidence private", async () => {
      const doc = await uploadDocument(hod, caseId, pdf("private.pdf"));
      evidenceId = doc.id;
      const shared = await uploadDocument(hod, caseId, pdf("shared.pdf"));
      sharedEvidenceId = shared.id;
      expect(doc.href).toBe(`/api/v1/conduct-documents/${doc.id}`);
      expect(doc.sharedWithStudent).toBe(false);
      await expect(uploadDocument(hod, caseId, { bytes: Buffer.from("MZ not a pdf"), contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(hod, caseId, { bytes: PDF, contentType: "text/html", fileName: "x.html" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(hod, caseId, { bytes: Buffer.alloc(5 * 1024 * 1024 + 1, 1), contentType: "application/pdf", fileName: "big.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(faculty, caseId, pdf())).rejects.toMatchObject({ status: 403 });
      const key = (await prisma.conductDocument.findUniqueOrThrow({ where: { id: doc.id } })).storageKey;
      expect(key).toMatch(new RegExp(`^conduct/${s1}/${caseId}/${doc.id}\\.pdf$`));
    });

    it("issues signed URLs only to authorized staff, and audits every access", async () => {
      expect(await getDocumentUrl(hod, evidenceId)).toMatch(/^https?:\/\//);
      for (const actor of [faculty, mentor, hodOther, student1, student2]) await expect(getDocumentUrl(actor, evidenceId), actor.name).rejects.toBeTruthy();
      await expect(getDocumentUrl(student1, evidenceId)).rejects.toMatchObject({ status: 404 });
      expect(await prisma.auditLog.count({ where: { action: "CONDUCT_DOCUMENT_VIEWED", targetId: caseId, actorId: hod.userId } })).toBeGreaterThan(0);
    });
  });

  describe("student right to respond", () => {
    it("shares only the summary and chosen evidence when asking for a response", async () => {
      await expect(requestResponse(reporter, caseId, responseRequestSchema.parse({ sharedSummary: "A summary for the student." }))).rejects.toMatchObject({ status: 403 });
      expect(() => responseRequestSchema.parse({ sharedSummary: "A summary for the student.", deadline: day(-2) })).toThrow();
      const requested = await requestResponse(hod, caseId, responseRequestSchema.parse({ sharedSummary: "You are asked to respond about the quiz on the stated date.", deadline: day(7), documentIds: [sharedEvidenceId] }));
      expect(requested.status).toBe("AWAITING_RESPONSE");
      expect(requested.finding).toBeNull();
      await expect(requestResponse(hod, caseId, responseRequestSchema.parse({ sharedSummary: "Second request attempt." }))).rejects.toMatchObject({ status: 409 });

      const mine = await getMyCase(student1, caseId);
      expect(mine).toMatchObject({ caseNumber, stage: "RESPONSE_REQUESTED", canRespond: true, outcome: null });
      expect(mine.evidence.map((d) => d.id)).toEqual([sharedEvidenceId]);
      const blob = JSON.stringify(await listMyCases(student1));
      for (const secret of [SECRET_DESCRIPTION, SECRET_NOTE, "quiz incident", hod.userId, reporter.userId, "Student 1"]) expect(blob).not.toContain(secret);
      await expect(getMyCase(student2, caseId)).rejects.toMatchObject({ status: 404 });
      expect(await listMyCases(student2)).toEqual([]);
    });

    it("lets the student open shared evidence but not the private evidence", async () => {
      expect(await getDocumentUrl(student1, sharedEvidenceId)).toMatch(/^https?:\/\//);
      await expect(getDocumentUrl(student1, evidenceId)).rejects.toMatchObject({ status: 404 });
      await expect(getDocumentUrl(student2, sharedEvidenceId)).rejects.toMatchObject({ status: 404 });
    });

    it("records one timestamped response with attachments, and never overwrites it", async () => {
      await expect(submitResponse(student2, caseId, responseSchema.parse({ body: "I am someone else entirely." }))).rejects.toMatchObject({ status: 404 });
      await expect(submitResponse(student1, caseId, responseSchema.parse({ body: "short body that is fine" }), [{ bytes: Buffer.from("not a pdf"), contentType: "application/pdf", fileName: "bad.pdf" }])).rejects.toMatchObject({ status: 400 });
      expect(await prisma.conductStudentResponse.count({ where: { caseId } })).toBe(0);

      const view = await submitResponse(student1, caseId, responseSchema.parse({ body: "I did not copy anyone; here is my own working." }), [pdf("my-working.pdf")]);
      expect(view.stage).toBe("RESPONSE_SUBMITTED");
      expect(view.canRespond).toBe(false);
      expect(view.requests[0].response).toMatchObject({ body: "I did not copy anyone; here is my own working.", isLate: false });
      expect(view.requests[0].response?.submittedAt).toBeInstanceOf(Date);
      expect(view.requests[0].response?.attachments).toHaveLength(1);
      await expect(submitResponse(student1, caseId, responseSchema.parse({ body: "A second attempt to overwrite." }))).rejects.toMatchObject({ status: 409 });
      expect(await prisma.conductStudentResponse.count({ where: { caseId } })).toBe(1);

      const staff = await getCase(hod, caseId);
      expect(staff.status).toBe("RESPONSE_RECEIVED");
      expect(staff.responses[0].body).toContain("did not copy");
      expect(staff.responses[0].attachments).toHaveLength(1);
      expect(await getDocumentUrl(hod, staff.responses[0].attachments[0].id)).toMatch(/^https?:\/\//);
      expect(await getDocumentUrl(student1, staff.responses[0].attachments[0].id)).toMatch(/^https?:\/\//);
      await expect(getDocumentUrl(student2, staff.responses[0].attachments[0].id)).rejects.toMatchObject({ status: 404 });
      await expect(removeDocument(hod, staff.responses[0].attachments[0].id)).rejects.toMatchObject({ status: 403 });
    });

    it("keeps staff notes on the response away from the student", async () => {
      await addNote(hod, caseId, noteSchema.parse({ kind: "RESPONSE", body: `${tag} response looks consistent` }));
      expect(JSON.stringify(await getMyCase(student1, caseId))).not.toContain("looks consistent");
    });

    it("flags a late response but still accepts it", async () => {
      const late = await report(reporter, s2, { title: `${tag} late response` });
      await startReview(hod, late.id);
      await requestResponse(hod, late.id, responseRequestSchema.parse({ sharedSummary: "Please respond to this matter.", deadline: day(1) }));
      await prisma.conductResponseRequest.updateMany({ where: { caseId: late.id }, data: { deadline: new Date(`${day(-2)}T00:00:00.000Z`) } });
      const view = await submitResponse(student2, late.id, responseSchema.parse({ body: "Sorry this is late but here it is." }));
      expect(view.requests[0].response?.isLate).toBe(true);
    });
  });

  describe("decision", () => {
    it("separates the allegation from the finding: no decision without an explicit review step", async () => {
      await expect(recordDecision(hod, caseId, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Straight to confirmed." }))).rejects.toMatchObject({ status: 409 });
      const fresh = await report(reporter, s1, { title: `${tag} direct` });
      await expect(recordDecision(hod, fresh.id, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Straight to confirmed." }))).rejects.toMatchObject({ status: 409 });
      expect(await prisma.conductDecision.count({ where: { caseId: fresh.id } })).toBe(0);
    });

    it("cannot confirm a finding when the student was never invited to respond", async () => {
      const noInvite = await report(reporter, s2, { title: `${tag} no invite` });
      await startReview(hod, noInvite.id);
      await markReadyForDecision(hod, noInvite.id);
      await expect(recordDecision(hod, noInvite.id, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Not given a chance to respond." }))).rejects.toMatchObject({ status: 409 });
      const cleared = await recordDecision(hod, noInvite.id, decisionSchema.parse({ finding: "NOT_SUBSTANTIATED", rationale: "Insufficient evidence at all." }));
      expect(cleared.status).toBe("NOT_SUBSTANTIATED");
      await expect(communicateDecision(hod, noInvite.id, communicateSchema.parse({ message: "Never invited, so no message." }))).rejects.toMatchObject({ status: 409 });
      expect((await closeCase(hod, noInvite.id, {})).status).toBe("CLOSED");
    });

    it("waits for a pending response unless the deadline has passed", async () => {
      const waiting = await report(reporter, s2, { title: `${tag} waiting` });
      await startReview(hod, waiting.id);
      await requestResponse(hod, waiting.id, responseRequestSchema.parse({ sharedSummary: "Please respond to this matter.", deadline: day(3) }));
      await expect(markReadyForDecision(hod, waiting.id)).rejects.toMatchObject({ status: 409 });
      await prisma.conductResponseRequest.updateMany({ where: { caseId: waiting.id }, data: { deadline: new Date(`${day(-1)}T00:00:00.000Z`) } });
      expect((await markReadyForDecision(hod, waiting.id)).status).toBe("DECISION_PENDING");
      expect((await recordDecision(hod, waiting.id, decisionSchema.parse({ finding: "CONFIRMED", rationale: "No response by the deadline." }))).status).toBe("CONFIRMED");
    });

    it("lets only an authorized non-reporter record the decision, and keeps decision history", async () => {
      await markReadyForDecision(hod, caseId);
      const reporterHod = await makeActor("hodreporter", "HOD_DEAN", [deptA]);
      const own = await report(reporterHod, s1, { title: `${tag} own report` });
      await startReview(reporterHod, own.id);
      await markReadyForDecision(reporterHod, own.id);
      await expect(recordDecision(reporterHod, own.id, decisionSchema.parse({ finding: "NOT_SUBSTANTIATED", rationale: "Deciding my own report." }))).rejects.toMatchObject({ status: 403 });
      await expect(recordDecision(reporter, caseId, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Faculty cannot decide." }))).rejects.toMatchObject({ status: 403 });
      await expect(recordDecision(hodOther, caseId, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Wrong department." }))).rejects.toMatchObject({ status: 403 });

      const decided = await recordDecision(hod, caseId, decisionSchema.parse({ finding: "CONFIRMED", rationale: "The student's own working did not explain the matching answers." }));
      expect(decided).toMatchObject({ status: "CONFIRMED", finding: "CONFIRMED" });
      await expect(recordDecision(hod, caseId, decisionSchema.parse({ finding: "INCONCLUSIVE", rationale: "Changing my mind." }))).rejects.toMatchObject({ status: 400 });
      const revised = await recordDecision(hod, caseId, decisionSchema.parse({ finding: "INCONCLUSIVE", rationale: "On reflection the evidence is thin.", revisionReason: "Further review" }));
      expect(revised.status).toBe("INCONCLUSIVE");
      expect(revised.decisions.map((d) => d.finding)).toEqual(["CONFIRMED", "INCONCLUSIVE"]);
      expect(revised.decisions.map((d) => d.current)).toEqual([false, true]);
      await recordDecision(hod, caseId, decisionSchema.parse({ finding: "CONFIRMED", rationale: "Restored after consulting the examiner.", revisionReason: "Examiner input" }));
    });

    it("hides the outcome from the student until it is formally communicated", async () => {
      expect((await getMyCase(student1, caseId)).outcome).toBeNull();
      expect(JSON.stringify(await getMyCase(student1, caseId))).not.toContain("CONFIRMED");
    });
  });

  describe("formal action, communication and closure", () => {
    it("records a formal warning as a plain record, with no automatic consequences", async () => {
      const marks = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s1 }, select: { academicStatus: true } });
      await expect(recordAction(reporter, caseId, actionSchema.parse({ kind: "FORMAL_WARNING", description: "Faculty cannot record actions." }))).rejects.toMatchObject({ status: 403 });
      const withAction = await recordAction(hod, caseId, actionSchema.parse({ kind: "FORMAL_WARNING", description: "Written warning to be kept on file." }));
      expect(withAction.actions).toHaveLength(1);
      expect(withAction.actions[0]).toMatchObject({ kind: "FORMAL_WARNING" });
      const after = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s1 }, select: { academicStatus: true } });
      expect(after).toEqual(marks);
    });

    it("cannot record an action for a case that is not confirmed", async () => {
      const cleared = (await prisma.conductCase.findFirstOrThrow({ where: { title: `${tag} no invite` } })).id;
      await expect(recordAction(hod, cleared, actionSchema.parse({ kind: "FORMAL_WARNING", description: "No finding exists." }))).rejects.toMatchObject({ status: 409 });
    });

    it("cannot close a confirmed case before the student has been told", async () => {
      await expect(closeCase(hod, caseId, {})).rejects.toMatchObject({ status: 409 });
    });

    it("tells the student the outcome only through the explicit communication", async () => {
      const decisionDoc = await uploadDocument(hod, caseId, pdf("warning.pdf"), "DECISION_DOCUMENT");
      expect(decisionDoc.sharedWithStudent).toBe(false);
      await expect(getDocumentUrl(student1, decisionDoc.id)).rejects.toMatchObject({ status: 404 });
      await communicateDecision(hod, caseId, communicateSchema.parse({ message: "The institution has recorded a formal warning." }));
      await expect(recordAction(hod, caseId, actionSchema.parse({ kind: "OTHER_DISCIPLINARY_ACTION", description: "Too late to add this." }))).rejects.toMatchObject({ status: 409 });
      await expect(communicateDecision(hod, caseId, communicateSchema.parse({ message: "Communicating a second time." }))).rejects.toMatchObject({ status: 409 });

      const mine = await getMyCase(student1, caseId);
      expect(mine.stage).toBe("OUTCOME_COMMUNICATED");
      expect(mine.outcome).toMatchObject({ finding: "CONFIRMED", message: "The institution has recorded a formal warning." });
      expect(mine.outcome?.actions.map((a) => a.kind)).toEqual(["FORMAL_WARNING"]);
      expect(mine.outcome?.documents.map((d) => d.id)).toEqual([decisionDoc.id]);
      expect(await getDocumentUrl(student1, decisionDoc.id)).toMatch(/^https?:\/\//);
      expect(JSON.stringify(mine)).not.toContain("own working did not explain");
    });

    it("closes the case, keeps the finding and history, and then refuses further changes", async () => {
      const closed = await closeCase(hod, caseId, { remarks: "Warning delivered." });
      expect(closed).toMatchObject({ status: "CLOSED", finding: "CONFIRMED", closeRemarks: "Warning delivered." });
      expect(closed.closedAt).toBeInstanceOf(Date);
      await expect(addNote(hod, caseId, noteSchema.parse({ body: "After closure" }))).rejects.toMatchObject({ status: 409 });
      await expect(closeCase(hod, caseId, {})).rejects.toMatchObject({ status: 409 });
      await expect(uploadDocument(hod, caseId, pdf())).rejects.toMatchObject({ status: 409 });
      const history = (await getCaseHistory(admin, caseId)).map((h) => h.action);
      for (const a of ["REPORTED", "REVIEW_STARTED", "RESPONSE_REQUESTED", "RESPONSE_SUBMITTED", "MARKED_READY", "DECISION_RECORDED", "ACTION_RECORDED", "DECISION_COMMUNICATED", "CLOSED"]) expect(history).toContain(a);
    });
  });

  describe("audit trail", () => {
    it("records who did what, without any confidential text", async () => {
      const entries = await prisma.auditLog.findMany({ where: { targetId: caseId, targetType: "CONDUCT" } });
      const by = (action: string) => entries.filter((e) => e.action === action);
      expect(by("CONDUCT_CASE_REPORTED")[0].actorId).toBe(reporter.userId);
      expect(by("CONDUCT_RESPONSE_REQUESTED")[0].actorId).toBe(hod.userId);
      expect(by("CONDUCT_RESPONSE_SUBMITTED")[0].actorId).toBe(s1);
      expect(by("CONDUCT_DECISION_RECORDED").length).toBeGreaterThanOrEqual(1);
      expect(by("CONDUCT_DECISION_RECORDED")[0].actorId).toBe(hod.userId);
      expect(by("CONDUCT_DECISION_COMMUNICATED")).toHaveLength(1);
      expect(by("CONDUCT_CASE_CLOSED")[0].actorId).toBe(hod.userId);
      expect(by("CONDUCT_HISTORY_VIEWED").length).toBeGreaterThan(0);
      const blob = JSON.stringify(entries.map((e) => [e.summary, e.targetLabel, e.changes]));
      for (const secret of [SECRET_DESCRIPTION, SECRET_NOTE, "formal warning", "own working"]) expect(blob).not.toContain(secret);
    });
  });

  describe("statistics", () => {
    it("distinguishes reported incidents from findings and stays inside the department", async () => {
      const dept = await getConductOverview(hod, overviewFilterSchema.parse({}));
      expect(dept.scopeLabel).toBe("Your department");
      expect(dept.totalReported).toBeGreaterThan(dept.confirmed);
      expect(dept.confirmed).toBeGreaterThanOrEqual(2);
      expect(dept.closed).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(dept)).not.toMatch(/Student \d|CND-|quiz/);
      const none = await getConductOverview(hodOther, overviewFilterSchema.parse({}));
      expect(none.totalReported).toBe(0);
      const all = await getConductOverview(admin, overviewFilterSchema.parse({ departmentId: deptA }));
      expect(all.totalReported).toBe(dept.totalReported);
    });
  });

  describe("leakage through general student APIs", () => {
    it("never exposes conduct data in profiles, directories or timelines", async () => {
      const profile = await getStudentProfile(admin, s1);
      const directory = await listStudents(admin, studentListQuerySchema.parse({ q: tag }));
      const timeline = await getStudentTimeline(admin, s1);
      const recognition = await getStudentRecognition(admin, s1);
      const blob = JSON.stringify([profile, directory, timeline, recognition]);
      for (const secret of [caseNumber, SECRET_DESCRIPTION, "CONDUCT", "quiz incident", "formal warning", "disciplinary"]) expect(blob.toLowerCase()).not.toContain(secret.toLowerCase());
      expect(Object.keys(profile).join(",").toLowerCase()).not.toMatch(/conduct|disciplin/);
    });
  });

  describe("configuration", () => {
    it("lets only an administrator manage incident categories", async () => {
      const code = `${tag.toUpperCase().replace(/-/g, "_")}_CAT`;
      const created = await createConductCategory(admin, categorySchema.parse({ code, name: `${tag} category` }));
      expect(created.isActive).toBe(true);
      await expect(createConductCategory(hod, categorySchema.parse({ code: `${code}2`, name: `${tag} other` }))).rejects.toMatchObject({ status: 403 });
      await expect(createConductCategory(admin, categorySchema.parse({ code, name: `${tag} again` }))).rejects.toMatchObject({ status: 409 });
    });
  });
});
