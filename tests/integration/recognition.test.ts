import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  badgeSchema,
  categorySchema,
  createBadge,
  createCategory,
  createRecognition,
  deleteRecognition,
  getDocumentUrl,
  getRecognition,
  getRecognitionOptions,
  getRecognitionOverview,
  getStudentRecognition,
  listCategories,
  listRecognitions,
  overviewFilterSchema,
  recognitionCreateSchema,
  recognitionListSchema,
  recognitionStatusSchema,
  recognitionUpdateSchema,
  removeDocument,
  setRecognitionStatus,
  updateBadge,
  updateCategory,
  updateRecognition,
  uploadDocument,
} from "@/modules/recognition";
import { createStudent, createStudentSchema } from "@/modules/students";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `rc-${randomUUID().slice(0, 8)}`;
const code = tag.toUpperCase().replace(/-/g, "_");
const email = (n: string) => `${tag}.${n}@example.edu`;
const PDF = Buffer.from("%PDF-1.4 certificate");
const day = (offset = 0) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

type RoleName = Actor["roles"][number];

async function makeActor(name: string, role: RoleName, departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  return { userId: user.id, name, email: user.email, roles: [role], departmentIds } as Actor;
}

describe.skipIf(!configured)("student recognition (database)", () => {
  let admin: Actor;
  let hod: Actor;
  let hodOther: Actor;
  let faculty: Actor;
  let facultyOther: Actor;
  let mentor: Actor;
  let student1: Actor;
  let student2: Actor;
  let s1: string;
  let s2: string;
  let s3: string;
  let deptA: string;
  let deptB: string;
  let category: string;
  let otherCategory: string;
  let badge: string;
  let otherBadge: string;
  let first: string;
  let docId: string;

  const body = (studentId: string, extra: object = {}) => recognitionCreateSchema.parse({ studentId, categoryId: category, badgeId: badge, title: `${tag} Gold medal`, recognitionDate: day(-5), remarks: "Outstanding work.", ...extra });
  const list = (actor: Actor, extra: object = {}) => listRecognitions(actor, recognitionListSchema.parse({ q: tag, ...extra }));

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    hod = await makeActor("hod", "HOD_DEAN", [deptA]);
    hodOther = await makeActor("hodother", "HOD_DEAN", [deptB]);
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    facultyOther = await makeActor("facultyother", "FACULTY", [deptB]);
    mentor = await makeActor("mentor", "MENTOR", [deptA]);
    const mk = async (n: number, departmentId: string) =>
      (await createStudent(admin, createStudentSchema.parse({ name: `Student ${n}`, email: email(`s${n}`), admissionNumber: `${tag}-A${n}`, institutionalId: `${tag}-I${n}`, admissionYear: 2022, accountStatus: "PENDING_ACTIVATION", departmentId }))).id;
    s1 = await mk(1, deptA);
    s2 = await mk(2, deptA);
    s3 = await mk(3, deptB);
    student1 = { userId: s1, name: "Student 1", roles: ["STUDENT"], studentId: s1 };
    student2 = { userId: s2, name: "Student 2", roles: ["STUDENT"], studentId: s2 };
    category = (await createCategory(admin, categorySchema.parse({ code: `${code}_A`, name: `${tag} Academic` }))).id;
    otherCategory = (await createCategory(admin, categorySchema.parse({ code: `${code}_B`, name: `${tag} Sports` }))).id;
    badge = (await createBadge(admin, category, badgeSchema.parse({ name: `${tag} Topper` }))).id;
    otherBadge = (await createBadge(admin, otherCategory, badgeSchema.parse({ name: `${tag} Champion` }))).id;
  });

  afterAll(async () => {
    const docs = await prisma.recognitionDocument.findMany({ where: { recognition: { title: { contains: tag } } }, select: { storageKey: true } });
    const { storage } = await import("@/lib/storage");
    await Promise.all(docs.map((d) => storage.delete("recognition-documents", d.storageKey).catch(() => undefined)));
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.recognitionBadge.deleteMany({ where: { category: { code: { startsWith: code } } } });
    await prisma.recognitionCategory.deleteMany({ where: { code: { startsWith: code } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  describe("the seeded catalogue", () => {
    it("ships the seven recognition categories as configuration, not code", async () => {
      const names = (await prisma.recognitionCategory.findMany({ where: { code: { in: ["ACADEMIC_EXCELLENCE", "LEADERSHIP", "INNOVATION", "SPORTS_CULTURAL", "VOLUNTEERING", "REPRESENTATION", "DISCIPLINE"] } } })).length;
      expect(names).toBe(7);
    });
  });

  describe("creation and validation", () => {
    it("creates a recognition for an existing student, by internal or institutional ID", async () => {
      const created = await createRecognition(faculty, body(s1));
      first = created.id;
      expect(created).toMatchObject({ title: `${tag} Gold medal`, status: "ACTIVE", remarks: "Outstanding work." });
      expect(created.student.id).toBe(s1);
      expect(created.badge?.id).toBe(badge);
      expect(created.createdBy?.id).toBe(faculty.userId);
      const byInstitutional = await createRecognition(hod, recognitionCreateSchema.parse({ institutionalId: `${tag}-I2`, categoryId: otherCategory, title: `${tag} Sprint`, recognitionDate: day(-40) }));
      expect(byInstitutional.student.id).toBe(s2);
      expect(byInstitutional.badge).toBeNull();
    });

    it("rejects unknown students, bad catalogue choices and future dates", async () => {
      await expect(createRecognition(admin, body(randomUUID()))).rejects.toMatchObject({ status: 400 });
      await expect(createRecognition(admin, recognitionCreateSchema.parse({ institutionalId: "nope", categoryId: category, title: `${tag} x`, recognitionDate: day(-1) }))).rejects.toMatchObject({ status: 400 });
      await expect(createRecognition(admin, body(s1, { categoryId: otherCategory }))).rejects.toMatchObject({ status: 400 });
      await expect(createRecognition(admin, body(s1, { categoryId: randomUUID(), badgeId: null }))).rejects.toMatchObject({ status: 400 });
      expect(() => body(s1, { recognitionDate: day(10) })).toThrow();
      expect(() => body(s1, { title: "  " })).toThrow();
    });

    it("refuses inactive categories and badges for new records", async () => {
      const retired = await createBadge(admin, category, badgeSchema.parse({ name: `${tag} Retired`, isActive: false }));
      await expect(createRecognition(admin, body(s1, { badgeId: retired.id }))).rejects.toMatchObject({ status: 400 });
      await updateCategory(admin, otherCategory, { isActive: false });
      await expect(createRecognition(admin, body(s1, { categoryId: otherCategory, badgeId: null }))).rejects.toMatchObject({ status: 400 });
      await updateCategory(admin, otherCategory, { isActive: true });
    });
  });

  describe("role-based access", () => {
    it("limits who can record, by department scope", async () => {
      await expect(createRecognition(facultyOther, body(s1))).rejects.toMatchObject({ status: 403 });
      await expect(createRecognition(hodOther, body(s1))).rejects.toMatchObject({ status: 403 });
      await expect(createRecognition(student1, body(s1))).rejects.toMatchObject({ status: 403 });
      await expect(createRecognition(mentor, body(s1))).rejects.toMatchObject({ status: 403 });
      expect((await createRecognition(hodOther, body(s3, { title: `${tag} Other dept` }))).student.id).toBe(s3);
    });

    it("lets a mentor record for an assigned student", async () => {
      await prisma.mentorAssignment.create({ data: { studentId: s1, mentorId: mentor.userId, assignedById: admin.userId } });
      expect((await createRecognition(mentor, body(s1, { title: `${tag} Mentor note` }))).createdBy?.id).toBe(mentor.userId);
    });

    it("scopes reads: department staff see their department, students only their own", async () => {
      expect((await list(hod)).items.every((r) => r.student.id !== s3)).toBe(true);
      expect((await list(hodOther)).items.map((r) => r.student.id)).toEqual([s3]);
      expect((await list(admin)).total).toBeGreaterThanOrEqual(4);
      const mine = await list(student1);
      expect(mine.items.length).toBeGreaterThan(0);
      expect(mine.items.every((r) => r.student.id === s1)).toBe(true);
      await expect(getRecognition(student2, first)).rejects.toMatchObject({ status: 403 });
      await expect(getRecognition(hodOther, first)).rejects.toMatchObject({ status: 403 });
      expect((await getRecognition(student1, first)).canEdit).toBe(false);
      expect((await getRecognition(hod, first)).canEdit).toBe(true);
    });

    it("lets only staff with write access edit, and records the changes", async () => {
      await expect(updateRecognition(student1, first, recognitionUpdateSchema.parse({ title: "Mine now" }))).rejects.toMatchObject({ status: 403 });
      await expect(updateRecognition(hodOther, first, recognitionUpdateSchema.parse({ title: "Theirs" }))).rejects.toMatchObject({ status: 403 });
      const edited = await updateRecognition(hod, first, recognitionUpdateSchema.parse({ remarks: "Truly outstanding work.", issuingAuthority: "Dean of Studies" }));
      expect(edited).toMatchObject({ remarks: "Truly outstanding work.", issuingAuthority: "Dean of Studies" });
      expect(edited.updatedBy?.id).toBe(hod.userId);
      const audit = await prisma.auditLog.findFirstOrThrow({ where: { action: "RECOGNITION_UPDATED", targetId: first } });
      expect(audit.changes).toMatchObject({ fields: { remarks: { from: "Outstanding work.", to: "Truly outstanding work." } } });
      await expect(updateRecognition(hod, first, recognitionUpdateSchema.parse({ badgeId: otherBadge }))).rejects.toMatchObject({ status: 400 });
    });

    it("withdraws and restores with a reason, hiding withdrawn entries from the student", async () => {
      expect(() => recognitionStatusSchema.parse({ status: "WITHDRAWN" })).toThrow();
      const withdrawn = await setRecognitionStatus(hod, first, recognitionStatusSchema.parse({ status: "WITHDRAWN", reason: "Awarded to the wrong student" }));
      expect(withdrawn).toMatchObject({ status: "WITHDRAWN", withdrawnReason: "Awarded to the wrong student" });
      expect((await list(student1)).items.map((r) => r.id)).not.toContain(first);
      await expect(getRecognition(student1, first)).rejects.toMatchObject({ status: 404 });
      expect((await getStudentRecognition(student1, s1)).records.map((r) => r.id)).not.toContain(first);
      expect((await list(hod)).items.map((r) => r.id)).toContain(first);
      expect((await setRecognitionStatus(hod, first, recognitionStatusSchema.parse({ status: "ACTIVE" }))).status).toBe("ACTIVE");
    });
  });

  describe("search, filters and pagination", () => {
    it("filters by category, badge, department, batch and year", async () => {
      expect((await list(admin, { categoryId: otherCategory })).items.every((r) => r.category.id === otherCategory)).toBe(true);
      expect((await list(admin, { badgeId: badge })).items.every((r) => r.badge?.id === badge)).toBe(true);
      expect((await list(admin, { departmentId: deptB })).items.map((r) => r.student.id)).toEqual([s3]);
      expect((await list(admin, { admissionYear: 2022 })).total).toBeGreaterThan(0);
      expect((await list(admin, { admissionYear: 1999 })).total).toBe(0);
      const thisYear = new Date().getUTCFullYear();
      expect((await list(admin, { year: thisYear })).total).toBeGreaterThan(0);
      expect((await list(admin, { year: 2001 })).total).toBe(0);
    });

    it("searches by student name, institutional ID and title", async () => {
      expect((await listRecognitions(admin, recognitionListSchema.parse({ q: `${tag}-I3` }))).items.map((r) => r.student.id)).toEqual([s3]);
      expect((await listRecognitions(admin, recognitionListSchema.parse({ q: "Sprint", departmentId: deptA }))).items.length).toBeGreaterThan(0);
      expect((await listRecognitions(admin, recognitionListSchema.parse({ q: `${tag}-nomatch` }))).total).toBe(0);
    });

    it("paginates and clamps past the last page", async () => {
      const page1 = await list(admin, { pageSize: 2 });
      expect(page1.items).toHaveLength(2);
      expect(page1.pageCount).toBe(Math.ceil(page1.total / 2));
      const last = await list(admin, { pageSize: 2, page: 99 });
      expect(last.page).toBe(last.pageCount);
      expect(new Set([...page1.items, ...(await list(admin, { pageSize: 2, page: 2 })).items].map((r) => r.id)).size).toBeGreaterThanOrEqual(3);
    });

    it("offers filter options within the viewer's scope", async () => {
      const options = await getRecognitionOptions(hod);
      expect(options.departments.map((d) => d.id)).toContain(deptA);
      expect(options.departments.map((d) => d.id)).not.toContain(deptB);
      expect(options.categories.map((c) => c.id)).toContain(category);
    });
  });

  describe("student profile integration", () => {
    it("shows a student their own recognition on their profile and refuses everyone else's", async () => {
      const own = await getStudentRecognition(student1, s1);
      expect(own.records.length).toBeGreaterThan(0);
      expect(own.canRecord).toBe(false);
      await expect(getStudentRecognition(student1, s2)).rejects.toMatchObject({ status: 403 });
      expect((await getStudentRecognition(hod, s1)).canRecord).toBe(true);
      await expect(getStudentRecognition(hodOther, s1)).rejects.toMatchObject({ status: 403 });
    });
  });

  describe("documents", () => {
    it("validates the file, then keeps certificates private behind signed URLs", async () => {
      const doc = await uploadDocument(hod, first, { bytes: PDF, contentType: "application/pdf", fileName: "../certificate.pdf" });
      docId = doc.id;
      expect(doc.fileName).toBe("certificate.pdf");
      expect(doc.href).toBe(`/api/v1/recognition-documents/${doc.id}`);
      await expect(uploadDocument(hod, first, { bytes: Buffer.from("MZ fake"), contentType: "application/pdf", fileName: "x.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(hod, first, { bytes: PDF, contentType: "text/plain", fileName: "x.txt" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(hod, first, { bytes: Buffer.alloc(5 * 1024 * 1024 + 1, 1), contentType: "application/pdf", fileName: "big.pdf" })).rejects.toMatchObject({ status: 400 });
      await expect(uploadDocument(student1, first, { bytes: PDF, contentType: "application/pdf", fileName: "mine.pdf" })).rejects.toMatchObject({ status: 403 });
    });

    it("allows the student and scoped staff to open it, and refuses others", async () => {
      expect(await getDocumentUrl(student1, docId)).toMatch(/^https?:\/\//);
      expect(await getDocumentUrl(hod, docId)).toMatch(/^https?:\/\//);
      await expect(getDocumentUrl(student2, docId)).rejects.toMatchObject({ status: 403 });
      await expect(getDocumentUrl(hodOther, docId)).rejects.toMatchObject({ status: 403 });
      expect(await prisma.auditLog.count({ where: { action: "RECOGNITION_DOCUMENT_VIEWED", targetId: first, actorId: hod.userId } })).toBe(1);
    });

    it("hides a retired document from the student but not from staff", async () => {
      await expect(removeDocument(student1, docId)).rejects.toMatchObject({ status: 403 });
      await removeDocument(hod, docId);
      await expect(getDocumentUrl(student1, docId)).rejects.toMatchObject({ status: 404 });
      expect((await getRecognition(student1, first)).documents).toEqual([]);
      expect((await getRecognition(hod, first)).documents.map((d) => d.id)).toEqual([docId]);
    });

    it("does not reach conduct documents or storage buckets", async () => {
      expect((await prisma.recognitionDocument.findUniqueOrThrow({ where: { id: docId } })).storageKey.startsWith("recognition/")).toBe(true);
    });
  });

  describe("statistics", () => {
    it("counts active recognitions by category, department, batch and year within scope", async () => {
      const o = await getRecognitionOverview(admin, overviewFilterSchema.parse({}));
      expect(o.total).toBeGreaterThanOrEqual(4);
      expect(o.byCategory.some((c) => c.key === category)).toBe(true);
      expect(o.topCategories.length).toBeLessThanOrEqual(5);
      const dept = await getRecognitionOverview(hod, overviewFilterSchema.parse({}));
      expect(dept.byDepartment.every((d) => d.key === deptA)).toBe(true);
      await expect(getRecognitionOverview(student1, overviewFilterSchema.parse({}))).rejects.toMatchObject({ status: 403 });
    });

    it("excludes withdrawn recognitions", async () => {
      const before = (await getRecognitionOverview(admin, overviewFilterSchema.parse({ departmentId: deptA }))).total;
      await setRecognitionStatus(hod, first, recognitionStatusSchema.parse({ status: "WITHDRAWN", reason: "Testing statistics" }));
      expect((await getRecognitionOverview(admin, overviewFilterSchema.parse({ departmentId: deptA }))).total).toBe(before - 1);
      await setRecognitionStatus(hod, first, recognitionStatusSchema.parse({ status: "ACTIVE" }));
    });
  });

  describe("configuration", () => {
    it("lets only an administrator manage categories and badges, and keeps them as configuration", async () => {
      await expect(createCategory(hod, categorySchema.parse({ code: `${code}_C`, name: `${tag} Nope` }))).rejects.toMatchObject({ status: 403 });
      await expect(createBadge(faculty, category, badgeSchema.parse({ name: `${tag} Nope` }))).rejects.toMatchObject({ status: 403 });
      await expect(createCategory(admin, categorySchema.parse({ code: `${code}_A`, name: `${tag} Dup` }))).rejects.toMatchObject({ status: 409 });
      await expect(createBadge(admin, category, badgeSchema.parse({ name: `${tag} Topper` }))).rejects.toMatchObject({ status: 409 });
      const renamed = await updateBadge(admin, badge, { name: `${tag} Topper of the year` });
      expect(renamed.name).toContain("of the year");
      expect((await getRecognition(admin, first)).badge?.name).toContain("of the year");
    });

    it("shows inactive entries only to those who configure them", async () => {
      const forAdmin = await listCategories(admin);
      expect(forAdmin.find((c) => c.id === category)?.badges.some((b) => !b.isActive)).toBe(true);
      const forHod = await listCategories(hod);
      expect(forHod.find((c) => c.id === category)?.badges.every((b) => b.isActive)).toBe(true);
    });
  });

  describe("deletion", () => {
    it("deletes an entry made in error and keeps the audit record", async () => {
      const mistake = await createRecognition(hod, body(s2, { title: `${tag} Mistake` }));
      // Delete is not in the HoD / Faculty presets; only the administrator holds it by default.
      await expect(deleteRecognition(faculty, mistake.id)).rejects.toMatchObject({ status: 403 });
      await expect(deleteRecognition(hod, mistake.id)).rejects.toMatchObject({ status: 403 });
      await deleteRecognition(admin, mistake.id);
      await expect(getRecognition(hod, mistake.id)).rejects.toMatchObject({ status: 404 });
      expect(await prisma.auditLog.count({ where: { action: "RECOGNITION_DELETED", targetId: mistake.id } })).toBe(1);
    });
  });
});
