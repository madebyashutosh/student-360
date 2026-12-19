import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { syncModuleRegistry } from "@/modules/access/sync";
import { auditQuerySchema, listAuditLogs, recordAudit } from "@/modules/audit";
import { achievementCreateSchema, achievementSubmitSchema, createAchievement, reviewAchievement, reviewSchema, submitAchievement, updateAchievement, achievementUpdateSchema } from "@/modules/events";
import { createPlacement, placementCreateSchema, placementUpdateSchema, reviewPlacement, reviewSchema as placementReviewSchema, updatePlacement } from "@/modules/placements";
import { createStudent, createStudentSchema, updateStudent, updateStudentSchema } from "@/modules/students";
import { getGovernanceOverview, getRecordProvenance, getVerificationHistory, getVerificationOverview, verificationFilterSchema } from "@/modules/verification";

const configured = !!process.env.DATABASE_URL;
const tag = `vg-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const today = () => new Date().toISOString().slice(0, 10);
const year = new Date().getUTCFullYear();

type RoleName = Actor["roles"][number];
type ModuleAction = "VIEW" | "CREATE" | "EDIT" | "DELETE" | "APPROVE" | "MANAGE" | "EXPORT";

async function makeActor(name: string, role: RoleName, departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

describe.skipIf(!configured)("verification, governance and audit (database)", () => {
  let admin: Actor;
  let coordinator: Actor;
  let hodA: Actor;
  let hodB: Actor;
  let faculty: Actor;
  let placementStaff: Actor;
  let mentor: Actor;
  let student1: Actor;
  let student2: Actor;
  let s1: string;
  let s2: string;
  let deptA: string;
  let deptB: string;
  // Stored module permissions this test changes, put back in afterAll.
  const touched: { role: RoleName; moduleKey: string; action: ModuleAction; had: boolean }[] = [];

  async function setModule(role: RoleName, moduleKey: string, action: ModuleAction, on: boolean) {
    const where = { role, moduleKey, action };
    const had = (await prisma.rolePermission.count({ where })) > 0;
    touched.push({ ...where, had });
    if (on && !had) await prisma.rolePermission.create({ data: where });
    if (!on && had) await prisma.rolePermission.deleteMany({ where });
  }

  const submit = (actor: Actor, extra: object = {}) => submitAchievement(actor, achievementSubmitSchema.parse({ title: `${tag} cert`, category: "CERTIFICATION", achievementDate: today(), level: "INSTITUTIONAL", ...extra }));
  const decide = (decision: "APPROVE" | "REJECT" | "REQUEST_CORRECTION" | "START_REVIEW", remarks?: string) => reviewSchema.parse({ decision, remarks });
  const overview = (actor: Actor, extra: object = {}) => getVerificationOverview(actor, verificationFilterSchema.parse(extra));
  const logs = (actor: Actor, extra: object = {}) => listAuditLogs(actor, auditQuerySchema.parse({ pageSize: 50, ...extra }));

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordinator = await makeActor("coord", "EVENTS_COORDINATOR");
    hodA = await makeActor("hoda", "HOD_DEAN", [deptA]);
    hodB = await makeActor("hodb", "HOD_DEAN", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    placementStaff = await makeActor("placement", "PLACEMENT_STAFF");
    mentor = await makeActor("mentor", "MENTOR", [deptA]);

    for (const role of ["HOD_DEAN", "EVENTS_COORDINATOR", "PLACEMENT_STAFF"] as const) await setModule(role, "verification", "VIEW", true);
    await setModule("HOD_DEAN", "events", "VIEW", true);
    await setModule("HOD_DEAN", "events", "APPROVE", true);
    await setModule("EVENTS_COORDINATOR", "events", "VIEW", true);
    await setModule("EVENTS_COORDINATOR", "events", "CREATE", true);
    await setModule("EVENTS_COORDINATOR", "events", "APPROVE", true);
    await setModule("STUDENT", "events", "VIEW", true);
    await setModule("STUDENT", "events", "CREATE", true);
    await setModule("PLACEMENT_STAFF", "placements", "VIEW", true);
    await setModule("PLACEMENT_STAFF", "placements", "CREATE", true);
    await setModule("PLACEMENT_STAFF", "placements", "EDIT", true);
    await setModule("PLACEMENT_STAFF", "placements", "APPROVE", true);
    await setModule("FACULTY", "verification", "VIEW", true);
    await setModule("FACULTY", "events", "APPROVE", false);
    await setModule("HOD_DEAN", "audit-logs", "VIEW", true);
    await setModule("FACULTY", "audit-logs", "VIEW", true);

    const mk = async (n: number, departmentId: string) =>
      (await createStudent(admin, createStudentSchema.parse({ name: `Student ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2023, accountStatus: "PENDING_ACTIVATION", departmentId }))).id;
    s1 = await mk(1, deptA);
    s2 = await mk(2, deptB);
    student1 = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
    student2 = { userId: s2, name: "Student 2", roles: ["STUDENT"], studentId: s2 };
  });

  afterAll(async () => {
    for (const t of touched.reverse()) {
      const where = { role: t.role, moduleKey: t.moduleKey, action: t.action };
      const has = (await prisma.rolePermission.count({ where })) > 0;
      if (t.had && !has) await prisma.rolePermission.create({ data: where });
      if (!t.had && has) await prisma.rolePermission.deleteMany({ where });
    }
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("provenance", () => {
    it("records staff entry, bulk import, creator and later updaters for student profiles", async () => {
      const profile = await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s1 } });
      expect(profile).toMatchObject({ source: "OFFICIAL_STAFF", createdById: admin.userId, updatedById: null });

      const viaImport = await createStudent(admin, createStudentSchema.parse({ name: "Imported", email: email("imp"), admissionNumber: `${tag}-IMP`, institutionalId: `${tag}-IMP`, admissionYear: 2023, accountStatus: "PENDING_ACTIVATION", departmentId: deptA }), "BULK_IMPORT");
      expect(await prisma.studentProfile.findUniqueOrThrow({ where: { userId: viaImport.id }, select: { source: true, createdById: true } })).toEqual({ source: "BULK_IMPORT", createdById: admin.userId });

      await updateStudent(admin, s1, updateStudentSchema.parse({ name: "Student 1", institutionalId: `${tag}-I1`, admissionNumber: `${tag}-A1`, admissionYear: 2023, accountStatus: "PENDING_ACTIVATION", academicStatus: "ACTIVE", departmentId: deptA, phone: "9000000001" }));
      expect(await prisma.studentProfile.findUniqueOrThrow({ where: { userId: s1 }, select: { source: true, createdById: true, updatedById: true } })).toEqual({ source: "OFFICIAL_STAFF", createdById: admin.userId, updatedById: admin.userId });
    });

    it("derives student-submission provenance from the server, never from input", async () => {
      const raw = { title: `${tag} spoof`, category: "OTHER", achievementDate: today(), level: "INSTITUTIONAL", source: "STAFF", recordSource: "OFFICIAL_STAFF", createdById: admin.userId };
      const parsed = achievementSubmitSchema.parse(raw);
      expect(parsed).not.toHaveProperty("source");
      expect(parsed).not.toHaveProperty("createdById");
      const mine = await submitAchievement(student1, parsed);
      expect(await prisma.achievement.findUniqueOrThrow({ where: { id: mine.id }, select: { source: true, createdById: true } })).toEqual({ source: "STUDENT", createdById: s1 });
      const staff = await createAchievement(coordinator, achievementCreateSchema.parse({ studentId: s1, title: `${tag} award`, category: "SPORTS", achievementDate: today(), level: "STATE" }));
      expect(await prisma.achievement.findUniqueOrThrow({ where: { id: staff.id }, select: { source: true, createdById: true } })).toEqual({ source: "STAFF", createdById: coordinator.userId });
    });

    it("marks placement records as official staff entries and ignores a claimed source", async () => {
      const body = placementCreateSchema.parse({ studentId: s1, companyName: `${tag} Prov`, designation: "Engineer", status: "OFFERED", offerYear: year, source: "BULK_IMPORT" });
      expect(body).not.toHaveProperty("source");
      const created = await createPlacement(placementStaff, body);
      expect(await prisma.placementRecord.findUniqueOrThrow({ where: { id: created.id }, select: { source: true, createdById: true } })).toEqual({ source: "OFFICIAL_STAFF", createdById: placementStaff.userId });
    });
  });

  describe("verification overview", () => {
    let a1: string;
    let a2: string;
    let p1: string;

    beforeAll(async () => {
      a1 = (await submit(student1, { title: `${tag} A1` })).id;
      a2 = (await submit(student2, { title: `${tag} A2` })).id;
      p1 = (await createPlacement(admin, placementCreateSchema.parse({ studentId: s1, companyName: `${tag} Pending Co`, designation: "Analyst", status: "OFFERED", offerYear: year }))).id;
    });

    it("counts each record once, within the reviewer's department scope", async () => {
      const a = await overview(hodA, { departmentId: deptA });
      const items = a.items.items.map((i) => i.id);
      expect(items).toContain(a1);
      expect(items).not.toContain(a2);
      expect(a.totals.PENDING).toBeGreaterThanOrEqual(1);
      // hodA verifies achievements only: placement:verify is not in the HoD grants.
      expect(a.modules.map((m) => m.key)).toEqual(["events"]);
      expect(items).not.toContain(p1);
    });

    it("keeps breakdowns consistent with totals and never exposes another department", async () => {
      const b = await overview(hodB, { departmentId: deptB });
      expect(b.items.items.every((i) => i.student.id === s2)).toBe(true);
      const sum = (rows: { total: number }[]) => rows.reduce((n, r) => n + r.total, 0);
      const all = await overview(admin, { pageSize: 50 });
      const total = all.totals.PENDING + all.totals.VERIFIED + all.totals.REJECTED + all.totals.CORRECTION_REQUESTED;
      expect(sum(all.byModule)).toBe(total);
      expect(sum(all.byDepartment)).toBe(total);
      expect(all.byModule.map((m) => m.key)).toEqual(["events"]);
      expect(all.items.total).toBe(total);
      const scoped = await overview(hodA);
      expect(scoped.departments.map((d) => d.id)).toEqual([deptA]);
    });

    it("filters by module, status, source and submission date", async () => {
      const placements = await overview(placementStaff, { module: "placements", departmentId: deptA });
      expect(placements.items.items.every((i) => i.module === "placements")).toBe(true);
      expect(placements.items.items.map((i) => i.id)).toContain(p1);
      expect((await overview(admin, { departmentId: deptA, source: "BULK_IMPORT" })).items.total).toBe(0);
      const student = await overview(admin, { departmentId: deptA, source: "STUDENT_SUBMISSION", status: "PENDING" });
      expect(student.items.items.map((i) => i.id)).toContain(a1);
      expect(student.items.items.every((i) => i.source === "STUDENT_SUBMISSION" && i.status === "PENDING")).toBe(true);
      expect((await overview(admin, { departmentId: deptA, from: "2999-01-01" })).items.total).toBe(0);
    });

    it("limits the dashboard to people who can verify something", async () => {
      await expect(overview(student1)).rejects.toMatchObject({ status: 403 });
      await expect(overview(mentor)).rejects.toMatchObject({ status: 403 });
      // Faculty hold the module but no APPROVE on events (removed above), so they have nothing to review.
      await expect(overview(faculty)).rejects.toMatchObject({ status: 403 });
      const placement = await overview(placementStaff, { departmentId: deptA });
      expect(placement.modules.map((m) => m.key)).toEqual(["placements"]);
    });

    it("never includes conduct cases or records that need no verification", async () => {
      // The administrator holds the achievement verify grant only; placement verification belongs to Placement Staff.
      const all = await overview(admin, { pageSize: 50 });
      expect(all.modules.map((m) => m.key)).toEqual(["events"]);
      expect(JSON.stringify(all)).not.toMatch(/conduct/i);
      expect((await overview(placementStaff)).modules.map((m) => m.key)).toEqual(["placements"]);
    });

    it("lets only one of two concurrent decisions win", async () => {
      const id = (await submit(student1, { title: `${tag} race` })).id;
      const results = await Promise.allSettled([reviewAchievement(hodA, id, decide("APPROVE")), reviewAchievement(coordinator, id, decide("REJECT", "Not acceptable"))]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(await prisma.achievementVerificationEvent.count({ where: { achievementId: id, action: { in: ["APPROVED", "REJECTED"] } } })).toBe(1);
    });
  });

  describe("verification history", () => {
    it("keeps every cycle of an achievement: submit, correction, resubmit, verify", async () => {
      const a = await submit(student1, { title: `${tag} cycle` });
      await reviewAchievement(hodA, a.id, decide("REQUEST_CORRECTION", "Attach the certificate"));
      await updateAchievement(student1, a.id, achievementUpdateSchema.parse({ description: "Now with details" }));
      await reviewAchievement(hodA, a.id, decide("APPROVE", "Certificate checked"));
      const history = await getVerificationHistory(hodA, "events", a.id);
      const labels = history.map((h) => h.label);
      expect(labels[0]).toBe("SUBMITTED");
      expect(labels).toEqual(expect.arrayContaining(["CORRECTION_REQUESTED", "APPROVED"]));
      expect(history.find((h) => h.label === "CORRECTION_REQUESTED")).toMatchObject({ from: "PENDING", to: "CORRECTION_REQUESTED", remarks: "Attach the certificate" });
      expect(history.map((h) => h.to)).toEqual(["PENDING", "CORRECTION_REQUESTED", "PENDING", "VERIFIED"]);
      expect(history.at(-1)).toMatchObject({ from: "PENDING", to: "VERIFIED", remarks: "Certificate checked" });
      expect(history.every((h) => h.actor)).toBe(true);
      // The owner may read their own record's journey; other students and out-of-scope reviewers may not.
      expect((await getVerificationHistory(student1, "events", a.id)).map((h) => h.to)).toEqual(history.map((h) => h.to));
      await expect(getVerificationHistory(student2, "events", a.id)).rejects.toMatchObject({ status: 403 });
      await expect(getVerificationHistory(hodB, "events", a.id)).rejects.toMatchObject({ status: 403 });
    });

    it("keeps placement decisions after a correction round and never leaks the package", async () => {
      const created = await createPlacement(admin, placementCreateSchema.parse({ studentId: s1, companyName: `${tag} Cycle Co`, designation: "Dev", status: "OFFERED", offerYear: year, ctcLpa: 12.5 }));
      expect(created.verificationStatus).toBe("PENDING");
      await reviewPlacement(placementStaff, created.id, placementReviewSchema.parse({ decision: "REQUEST_CORRECTION", remarks: "Wrong joining year" }));
      await updatePlacement(admin, created.id, placementUpdateSchema.parse({ joiningYear: year + 1 }));
      await reviewPlacement(placementStaff, created.id, placementReviewSchema.parse({ decision: "VERIFY" }));
      const history = await getVerificationHistory(placementStaff, "placements", created.id);
      expect(history.map((h) => h.to)).toEqual(["PENDING", "CORRECTION_REQUESTED", "PENDING", "VERIFIED"]);
      expect(JSON.stringify(history)).not.toContain("12.5");
      await expect(getVerificationHistory(student1, "placements", created.id)).rejects.toMatchObject({ status: 403 });
    });

    it("preserves the self-verification policy of each module", async () => {
      const mine = await createAchievement(coordinator, achievementCreateSchema.parse({ studentId: s1, title: `${tag} self`, category: "SPORTS", achievementDate: today(), level: "STATE" }));
      await prisma.achievement.update({ where: { id: mine.id }, data: { status: "PENDING_VERIFICATION" } });
      await expect(reviewAchievement(coordinator, mine.id, decide("APPROVE"))).rejects.toMatchObject({ status: 403 });
      const placement = await createPlacement(placementStaff, placementCreateSchema.parse({ studentId: s1, companyName: `${tag} Self Co`, designation: "QA", status: "OFFERED", offerYear: year }));
      expect(placement.verificationStatus).toBe("VERIFIED");
      const governance = await getGovernanceOverview(admin);
      expect(governance.authorities.find((a) => a.module === "events")?.selfVerificationAllowed).toBe(false);
      expect(governance.authorities.find((a) => a.module === "placements")?.selfVerificationAllowed).toBe(true);
      await expect(getGovernanceOverview(hodA)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("student profile governance", () => {
    it("shows provenance and verification to authorised staff only", async () => {
      const staff = await getRecordProvenance(admin, s1);
      expect(staff.provenance).toMatchObject({ source: "OFFICIAL_STAFF", sourceLabel: "Official staff entry" });
      expect(staff.verification.map((v) => v.module)).toEqual(["events"]);
      const hod = await getRecordProvenance(hodA, s1);
      expect(hod.verification.map((v) => v.module)).toEqual(["events"]);
      const own = await getRecordProvenance(student1, s1);
      expect(own.provenance).toBeNull();
      expect(own.verification.map((v) => v.module).sort()).toEqual(["events", "placements"]);
      expect(JSON.stringify(own)).not.toMatch(/remarks|createdBy/);
    });

    it("refuses other students and out-of-scope staff", async () => {
      await expect(getRecordProvenance(student2, s1)).rejects.toMatchObject({ status: 403 });
      await expect(getRecordProvenance(hodB, s1)).rejects.toMatchObject({ status: 403 });
      await expect(getRecordProvenance(mentor, s1)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("audit log", () => {
    it("records verification decisions, record changes and creation with the actor and record reference", async () => {
      const a = await submit(student2, { title: `${tag} audited` });
      await reviewAchievement(hodB, a.id, decide("APPROVE", "Looks right"));
      const entries = await prisma.auditLog.findMany({ where: { targetId: a.id }, orderBy: { createdAt: "asc" } });
      expect(entries.map((e) => e.action)).toEqual(expect.arrayContaining(["ACHIEVEMENT_SUBMITTED", "ACHIEVEMENT_APPROVED"]));
      expect(entries.find((e) => e.action === "ACHIEVEMENT_APPROVED")).toMatchObject({ actorId: hodB.userId, targetType: "EVENTS" });
    });

    it("filters by actor, module, record, action and date range, with pagination", async () => {
      const a = await submit(student1, { title: `${tag} filtered` });
      await reviewAchievement(hodA, a.id, decide("APPROVE"));
      const byRecord = await logs(admin, { targetId: a.id, order: "asc" });
      expect(byRecord.items.map((e) => e.action)).toEqual(["ACHIEVEMENT_SUBMITTED", "ACHIEVEMENT_APPROVED"]);
      expect((await logs(admin, { actor: hodA.email, targetType: "EVENTS" })).items.every((e) => e.actorLabel === hodA.email && e.targetType === "EVENTS")).toBe(true);
      expect((await logs(admin, { targetId: a.id, action: "ACHIEVEMENT_APPROVED" })).total).toBe(1);
      const day = new Date().toISOString().slice(0, 10);
      expect((await logs(admin, { targetId: a.id, from: day, to: day })).total).toBe(2);
      expect((await logs(admin, { targetId: a.id, to: "2000-01-01" })).total).toBe(0);
      const paged = await logs(admin, { targetId: a.id, pageSize: 1, page: 2, order: "asc" });
      expect(paged.items.map((e) => e.action)).toEqual(["ACHIEVEMENT_APPROVED"]);
      expect(paged.paging).toMatchObject({ page: 2, pageCount: 2 });
    });

    it("audits access to the audit log itself, without recording filter values", async () => {
      await logs(admin, { q: "secret-search-term" });
      const entry = await prisma.auditLog.findFirstOrThrow({ where: { action: "AUDIT_LOG_VIEWED", actorId: admin.userId }, orderBy: { createdAt: "desc" } });
      expect(entry.targetType).toBe("AUDIT");
      expect(JSON.stringify(entry.changes)).toContain("q");
      expect(JSON.stringify(entry)).not.toContain("secret-search-term");
    });

    it("requires both the module permission and an audit:read grant, and scopes department viewers", async () => {
      // Faculty hold the module permission here but no audit:read grant: the second key is missing.
      await expect(logs(faculty)).rejects.toMatchObject({ status: 403 });
      await expect(logs(student1)).rejects.toMatchObject({ status: 403 });
      await expect(logs(mentor)).rejects.toMatchObject({ status: 403 });

      await prisma.auditLog.createMany({
        data: [
          { actorId: faculty.userId, actorLabel: faculty.email, action: "ACHIEVEMENT_CREATED", targetType: "EVENTS", summary: `${tag} in dept A`, changes: { note: "detail" } },
          { actorId: hodB.userId, actorLabel: hodB.email, action: "ACHIEVEMENT_CREATED", targetType: "EVENTS", summary: `${tag} in dept B` },
          { actorId: faculty.userId, actorLabel: faculty.email, action: "CONDUCT_CASE_VIEWED", targetType: "CONDUCT", summary: `${tag} conduct` },
          { actorId: faculty.userId, actorLabel: faculty.email, action: "USER_UPDATED", targetType: "USER", summary: `${tag} account` },
        ],
      });
      const viewed = await logs(hodA, { q: tag });
      const summaries = viewed.items.map((e) => e.summary);
      expect(summaries).toContain(`${tag} in dept A`);
      expect(summaries).not.toContain(`${tag} in dept B`);
      expect(summaries).not.toContain(`${tag} conduct`);
      expect(summaries).not.toContain(`${tag} account`);
      expect(viewed.items.every((e) => e.changes === null)).toBe(true);
      const adminView = await logs(admin, { q: tag });
      expect(adminView.items.map((e) => e.summary)).toEqual(expect.arrayContaining([`${tag} in dept B`, `${tag} conduct`]));
    });

    it("strips secrets and exposes no way to change or delete entries", async () => {
      await prisma.$transaction((tx) =>
        recordAudit(tx, { actor: { id: admin.userId, label: admin.email }, action: "USER_UPDATED", targetType: "USER", targetLabel: tag, summary: `${tag} secrets`, changes: { name: "x", password: "p", nested: { resetToken: "t", apiSecret: "s", keep: 1 } } }),
      );
      const row = await prisma.auditLog.findFirstOrThrow({ where: { summary: `${tag} secrets` } });
      expect(row.changes).toEqual({ name: "x", nested: { keep: 1 } });
      const api = await import("@/modules/audit");
      expect(Object.keys(api).filter((k) => /^(update|delete|remove|edit|purge)/i.test(k))).toEqual([]);
    });
  });

  describe("permission synchronisation", () => {
    it("seeds the verification module for reviewers only and never overrides an administrator's choice", async () => {
      const registered = await prisma.appModule.findUniqueOrThrow({ where: { key: "verification" } });
      expect(registered).toMatchObject({ category: "GOVERNANCE", enabled: true, actions: ["VIEW"] });
      expect(await prisma.rolePermission.count({ where: { moduleKey: "verification", role: { in: ["STUDENT", "MENTOR", "EXAMINATION_STAFF"] } } })).toBe(0);

      await prisma.rolePermission.deleteMany({ where: { role: "FACULTY", moduleKey: "verification" } });
      await prisma.$transaction((tx) => syncModuleRegistry(tx));
      expect(await prisma.rolePermission.count({ where: { role: "FACULTY", moduleKey: "verification" } })).toBe(0);
      // Existing module permissions are untouched by the sync.
      expect(await prisma.rolePermission.count({ where: { role: "HOD_DEAN", moduleKey: "events", action: "APPROVE" } })).toBe(1);
    });
  });
});
