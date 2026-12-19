import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { syncModuleRegistry } from "@/modules/access/sync";
import {
  createPlacement,
  deletePlacement,
  getDocumentUrl,
  getPlacement,
  getPlacementHistory,
  getPlacementOptions,
  getPlacementOverview,
  getStudentPlacements,
  listPlacements,
  overviewFilterSchema,
  placementCreateSchema,
  placementListSchema,
  placementUpdateSchema,
  removeDocument,
  reviewPlacement,
  reviewSchema,
  updatePlacement,
  uploadDocument,
} from "@/modules/placements";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `pl-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;
const PDF = Buffer.from("%PDF-1.4 offer letter");
const year = new Date().getUTCFullYear();

type RoleName = Actor["roles"][number];

async function makeActor(name: string, role: RoleName, departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

describe.skipIf(!configured)("placement records (database)", () => {
  let admin: Actor;
  let staff: Actor;
  let hod: Actor;
  let hodOther: Actor;
  let faculty: Actor;
  let student1: Actor;
  let student2: Actor;
  let s1: string;
  let s2: string;
  let s3: string;
  let deptA: string;
  let deptB: string;
  let acme: string;
  let docId: string;

  const body = (studentId: string, extra: object = {}) =>
    placementCreateSchema.parse({ studentId, companyName: `${tag} Acme`, designation: "Software Engineer", status: "OFFERED", offerYear: year, ctcLpa: 8.5, ...extra });
  const review = (decision: "VERIFY" | "REJECT" | "REQUEST_CORRECTION", remarks?: string) => reviewSchema.parse({ decision, remarks });
  const list = (actor: Actor, extra: object = {}) => listPlacements(actor, placementListSchema.parse({ q: tag, ...extra }));

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    staff = await makeActor("staff", "PLACEMENT_STAFF");
    hod = await makeActor("hod", "HOD_DEAN", [deptA]);
    hodOther = await makeActor("hodother", "HOD_DEAN", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);

    const mk = async (n: number, departmentId: string) =>
      (
        await createStudent(
          admin,
          createStudentSchema.parse({ name: `Student ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2022, accountStatus: "PENDING_ACTIVATION", departmentId }),
        )
      ).id;
    s1 = await mk(1, deptA);
    s2 = await mk(2, deptA);
    s3 = await mk(3, deptB);
    student1 = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
    student2 = { userId: s2, name: "Student 2", roles: ["STUDENT"], studentId: s2 };
  });

  afterAll(async () => {
    const docs = await prisma.placementDocument.findMany({ where: { placement: { companyName: { contains: tag } } }, select: { storageKey: true } });
    const { storage } = await import("@/lib/storage");
    await Promise.all(docs.map((d) => storage.delete("placement-documents", d.storageKey).catch(() => undefined)));
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("creation and student association", () => {
    it("creates a record verified on creation when the creator may verify, with history", async () => {
      const created = await createPlacement(staff, body(s1));
      acme = created.id;
      expect(created).toMatchObject({ verificationStatus: "VERIFIED", status: "OFFERED", ctcLpa: 8.5, offerYear: year });
      expect(created.student.id).toBe(s1);
      const history = await getPlacementHistory(staff, acme);
      expect(history.map((h) => h.action)).toEqual(["CREATED"]);
    });

    it("identifies the student by institutional ID and refuses unknown students", async () => {
      const byId = await createPlacement(staff, placementCreateSchema.parse({ institutionalId: `${tag}-I2`, companyName: `${tag} Globex`, designation: "Analyst", status: "ACCEPTED", offerYear: year }));
      expect(byId.student.id).toBe(s2);
      await expect(createPlacement(staff, placementCreateSchema.parse({ institutionalId: "nope-" + tag, companyName: `${tag} X`, designation: "Y", status: "OFFERED", offerYear: year }))).rejects.toMatchObject({ status: 400 });
      await expect(createPlacement(staff, body(randomUUID()))).rejects.toMatchObject({ status: 400 });
    });

    it("allows several offers for one student but not the same offer twice", async () => {
      const second = await createPlacement(staff, body(s1, { companyName: `${tag} Initech`, designation: "Developer", status: "ACCEPTED" }));
      const sameCompanyOtherRole = await createPlacement(staff, body(s1, { designation: "Data Engineer" }));
      expect(new Set([acme, second.id, sameCompanyOtherRole.id]).size).toBe(3);
      await expect(createPlacement(staff, body(s1, { companyName: `  ${tag.toUpperCase()}   acme `, designation: "software engineer" }))).rejects.toMatchObject({ status: 409 });
      expect(await prisma.placementRecord.count({ where: { studentId: s1 } })).toBe(3);
      const profile = await getStudentPlacements(staff, s1);
      expect(profile.records).toHaveLength(3);
      expect(profile.placedRecords).toBe(3);
    });

    it("starts records from users who cannot verify as pending", async () => {
      const pending = await createPlacement(admin, body(s3, { companyName: `${tag} Umbrella`, designation: "Tester" }));
      expect(pending.verificationStatus).toBe("PENDING");
    });

    it("refuses writes to everyone but placement staff and administrators", async () => {
      await expect(createPlacement(hod, body(s1, { companyName: `${tag} H` }))).rejects.toMatchObject({ status: 403 });
      await expect(createPlacement(faculty, body(s1, { companyName: `${tag} F` }))).rejects.toMatchObject({ status: 403 });
      await expect(createPlacement(student1, body(s1, { companyName: `${tag} S` }))).rejects.toMatchObject({ status: 403 });
      await expect(updatePlacement(hod, acme, placementUpdateSchema.parse({ designation: "Lead" }))).rejects.toMatchObject({ status: 403 });
      await expect(deletePlacement(student1, acme)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("status updates and verification", () => {
    it("updates the placement status and keeps the earlier value in history", async () => {
      const joined = await updatePlacement(staff, acme, placementUpdateSchema.parse({ status: "JOINED", joiningYear: year + 1 }));
      expect(joined).toMatchObject({ status: "JOINED", joiningYear: year + 1 });
      const history = await getPlacementHistory(staff, acme);
      expect(history.at(-1)).toMatchObject({ action: "EDITED", changes: { status: { from: "OFFERED", to: "JOINED" } } });
    });

    it("rejects an edit that breaks the year rules against the stored record", async () => {
      await expect(updatePlacement(staff, acme, placementUpdateSchema.parse({ joiningYear: year - 1 }))).rejects.toMatchObject({ status: 400 });
      await expect(updatePlacement(staff, acme, placementUpdateSchema.parse({ joiningYear: null }))).rejects.toMatchObject({ status: 400 });
    });

    it("runs the review workflow and records each decision", async () => {
      const pending = (await list(staff, { verificationStatus: "PENDING" })).items[0];
      expect(pending.canVerify).toBe(true);
      await expect(reviewPlacement(admin, pending.id, review("VERIFY"))).rejects.toMatchObject({ status: 403 });
      await expect(reviewPlacement(hod, pending.id, review("VERIFY"))).rejects.toMatchObject({ status: 403 });
      expect(() => review("REJECT")).toThrow();

      const asked = await reviewPlacement(staff, pending.id, review("REQUEST_CORRECTION", "Offer letter missing"));
      expect(asked).toMatchObject({ verificationStatus: "CORRECTION_REQUESTED", reviewRemarks: "Offer letter missing" });
      await expect(reviewPlacement(staff, pending.id, review("VERIFY"))).rejects.toMatchObject({ status: 409 });

      // Editing a record that is awaiting correction by someone who cannot verify returns it to pending.
      const reopened = await updatePlacement(admin, pending.id, placementUpdateSchema.parse({ designation: "QA Tester" }));
      expect(reopened.verificationStatus).toBe("PENDING");
      const verified = await reviewPlacement(staff, pending.id, review("VERIFY"));
      expect(verified.verificationStatus).toBe("VERIFIED");
      const rejected = await reviewPlacement(staff, pending.id, review("REJECT", "Duplicate entry"));
      expect(rejected.verificationStatus).toBe("REJECTED");
      const actions = (await getPlacementHistory(staff, pending.id)).map((h) => h.action);
      expect(actions).toEqual(["CREATED", "CORRECTION_REQUESTED", "EDITED", "VERIFIED", "REJECTED"]);
      expect(await prisma.auditLog.count({ where: { targetId: pending.id, action: "PLACEMENT_REJECTED" } })).toBe(1);
    });
  });

  describe("package and document confidentiality", () => {
    it("hides the package and documents from HoD but shows them to staff and the student themselves", async () => {
      const asStaff = await getPlacement(staff, acme);
      expect(asStaff.ctcLpa).toBe(8.5);
      const asHod = await getPlacement(hod, acme);
      expect(asHod).toMatchObject({ ctcLpa: null, confidentialVisible: false, documentCount: 0, documents: [] });
      expect((await getPlacement(student1, acme)).ctcLpa).toBe(8.5);
      expect((await list(hod)).items.every((r) => r.ctcLpa === null)).toBe(true);
      expect((await getStudentPlacements(hod, s1)).records.every((r) => r.ctcLpa === null)).toBe(true);
    });

    it("keeps records inside each viewer's scope", async () => {
      await expect(getPlacement(hodOther, acme)).rejects.toMatchObject({ status: 403 });
      await expect(getPlacement(student2, acme)).rejects.toMatchObject({ status: 403 });
      await expect(getStudentPlacements(student2, s1)).rejects.toMatchObject({ status: 403 });
      await expect(listPlacements(faculty, placementListSchema.parse({}))).rejects.toMatchObject({ status: 403 });
      expect((await list(hodOther)).total).toBe(1);
      expect((await list(student1)).items.every((r) => r.student.id === s1)).toBe(true);
      expect((await list(student1)).total).toBe(3);
      expect((await list(hod)).items.every((r) => r.student.id !== s3)).toBe(true);
    });

    it("stores documents privately, lets only authorized users open them and audits access", async () => {
      const doc = await uploadDocument(staff, acme, { bytes: PDF, contentType: "application/pdf", fileName: "../offer letter.pdf" });
      docId = doc.id;
      expect(doc.fileName).toBe("offer letter.pdf");
      expect(doc.href).toBe(`/api/v1/placement-documents/${doc.id}`);
      expect(JSON.stringify(doc)).not.toContain("placements/");
      expect(await getDocumentUrl(staff, docId)).toContain("X-Amz-Signature");
      expect(await getDocumentUrl(student1, docId)).toContain("X-Amz-Signature");
      await expect(getDocumentUrl(hod, docId)).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(student2, docId)).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(faculty, docId)).rejects.toMatchObject({ status: 403 });
      expect(await prisma.auditLog.count({ where: { action: "PLACEMENT_DOCUMENT_VIEWED", targetId: acme } })).toBe(1);
      expect((await getPlacement(staff, acme)).documents.map((d) => d.id)).toEqual([docId]);
    });

    it("validates document type, signature and who may upload", async () => {
      await expect(uploadDocument(staff, acme, { bytes: Buffer.from("MZ not a pdf"), contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(staff, acme, { bytes: PDF, contentType: "text/html", fileName: "x.html" })).rejects.toBeTruthy();
      await expect(uploadDocument(hod, acme, { bytes: PDF, contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 403 });
      await expect(uploadDocument(student1, acme, { bytes: PDF, contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 403 });
      await expect(removeDocument(hod, docId)).rejects.toMatchObject({ status: 403 });
    });

    it("retires a removed document and keeps it in history", async () => {
      await removeDocument(staff, docId);
      const view = await getPlacement(staff, acme);
      expect(view.documentCount).toBe(0);
      expect(view.documents[0].removedAt).not.toBeNull();
    });

    it("sends a verified record back to review when a non-verifier changes its documents", async () => {
      await uploadDocument(admin, acme, { bytes: PDF, contentType: "application/pdf", fileName: "second.pdf" });
      expect((await getPlacement(staff, acme)).verificationStatus).toBe("PENDING");
    });
  });

  describe("filters, pagination and statistics", () => {
    it("filters by every dimension and paginates", async () => {
      const all = await list(staff);
      expect(all.total).toBe(5);
      expect((await list(staff, { departmentId: deptA })).total).toBe(4);
      expect((await list(staff, { departmentId: deptB })).total).toBe(1);
      expect((await list(staff, { admissionYear: 2022 })).total).toBe(5);
      expect((await list(staff, { admissionYear: 2019 })).total).toBe(0);
      expect((await list(staff, { company: `  ${tag} ACME` })).total).toBe(2);
      expect((await list(staff, { offerYear: year })).total).toBe(5);
      expect((await list(staff, { status: "ACCEPTED" })).total).toBe(2);
      expect((await list(staff, { verificationStatus: "REJECTED" })).total).toBe(1);
      expect((await list(staff, { q: `${tag}-I2` })).total).toBe(1);
      const paged = await list(staff, { pageSize: 2, page: 3 });
      expect(paged).toMatchObject({ total: 5, page: 3, pageCount: 3 });
      expect(paged.items).toHaveLength(1);
      expect((await list(staff, { pageSize: 2, page: 9 })).page).toBe(3);
      const options = await getPlacementOptions(staff);
      expect(options.companies.map((c) => c.name)).toContain(`${tag} Acme`);
    });

    it("counts records and unique placed students separately from real data", async () => {
      const filter = overviewFilterSchema.parse({ admissionYear: 2022 });
      const o = await getPlacementOverview(staff, filter);
      const mine = (await list(staff, { pageSize: 100 })).items;
      expect(mine).toHaveLength(5);
      // Statistics are scoped to the viewer, so compare the tagged records through the department filter.
      const deptOnly = await getPlacementOverview(hod, filter);
      expect(deptOnly.totalRecords).toBe(4);
      expect(deptOnly.scopeLabel).toBe("Your department");
      expect(deptOnly.placedStudents).toBe(2);
      expect(deptOnly.totalRecords).toBeGreaterThan(deptOnly.placedStudents);
      expect(deptOnly.verification.reduce((n, v) => n + v.count, 0)).toBe(deptOnly.totalRecords);
      expect(o.totalRecords).toBeGreaterThanOrEqual(5);
      await expect(getPlacementOverview(student1, filter)).rejects.toMatchObject({ status: 403 });
      await expect(getPlacementOverview(faculty, filter)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("registry", () => {
    it("backfills the Approve action for roles whose preset includes it, once, without touching other choices", async () => {
      const where = { moduleKey: "placements", action: "APPROVE" as const };
      await prisma.rolePermission.deleteMany({ where });
      await prisma.appModule.update({ where: { key: "placements" }, data: { actions: ["VIEW", "CREATE", "EDIT", "DELETE", "EXPORT", "MANAGE"] } });
      await prisma.$transaction((tx) => syncModuleRegistry(tx));
      const roles = (await prisma.rolePermission.findMany({ where })).map((r) => r.role).sort();
      expect(roles).toEqual(["ADMINISTRATOR", "PLACEMENT_STAFF"]);
      await prisma.rolePermission.deleteMany({ where: { ...where, role: "PLACEMENT_STAFF" } });
      await prisma.$transaction((tx) => syncModuleRegistry(tx));
      expect(await prisma.rolePermission.count({ where: { ...where, role: "PLACEMENT_STAFF" } })).toBe(0);
      await prisma.rolePermission.create({ data: { ...where, role: "PLACEMENT_STAFF" } });
    });
  });

  describe("deletion", () => {
    it("deletes an entry made in error and audits it", async () => {
      const extra = await createPlacement(staff, body(s2, { companyName: `${tag} Delete`, designation: "Temp" }));
      await deletePlacement(staff, extra.id);
      await expect(getPlacement(staff, extra.id)).rejects.toMatchObject({ status: 404 });
      expect(await prisma.auditLog.count({ where: { targetId: extra.id, action: "PLACEMENT_DELETED" } })).toBe(1);
    });

    it("removes a student's records with the student", async () => {
      await prisma.user.delete({ where: { id: s3 } });
      expect(await prisma.placementRecord.count({ where: { studentId: s3 } })).toBe(0);
    });
  });
});
