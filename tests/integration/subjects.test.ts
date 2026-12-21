import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry, listRoleAssignments } from "@/modules/access";
import { getRoleReferences, getStructureReferences, getSubjectReferences } from "@/modules/references";
import {
  archiveOffering, archiveSubject, archiveVersion, createSubject, createSubjectSchema, createVersion, createVersionSchema, versionContentSchema, deleteSubject, discardDraft, getPublishedTopics,
  getSubjectOverview, getSubjectUsage, listCatalogue, subjectListQuerySchema, previewDraftDeletion, previewSubjectDeletion, listOfferings, listVersions, offeringListQuerySchema, publishVersion, restoreSubject, saveOffering, updateVersion,
} from "@/modules/subjects";

const confirmed = (impactToken: string) => ({ acknowledged: true as const, confirmation: "DELETE" as const, impactToken });

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `sj-${randomUUID().slice(0, 8)}`;
const topics = [{ type: "THEORY" as const, topic: "Arrays and lists" }, { type: "PRACTICAL" as const, topic: "Lab: linked lists" }];

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId: departmentIds[0] } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return actor;
}

describe.skipIf(!configured)("universal subjects (database)", () => {
  let admin: Actor;
  let coordA: Actor;
  let coordB: Actor;
  let student: Actor;
  let deptA: string;
  let deptB: string;
  let programId: string;
  let subjectId: string;

  const input = (code: string, departmentId = deptA) => createSubjectSchema.parse({ departmentId, code, name: `Data Structures ${code}`, credits: 4, semester: 1 });

  beforeAll(async () => {
    await ensureRegistry();
    deptA = (await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } })).id;
    deptB = (await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } })).id;
    for (const d of [deptA, deptB]) for (const n of [1, 2]) await prisma.semester.create({ data: { departmentId: d, number: n, name: `Semester ${n}` } });
    programId = (await prisma.program.create({ data: { departmentId: deptA, code: "BTECH", name: "B.Tech" } })).id;
    admin = await makeActor("admin", "ADMINISTRATOR");
    coordA = await makeActor("exama", "EXAMINATION_STAFF", [deptA]);
    coordB = await makeActor("examb", "EXAMINATION_STAFF", [deptB]);
    student = await makeActor("student", "STUDENT");
  });

  afterAll(async () => {
    const dept = { department: { code: { startsWith: tag } } };
    await prisma.subjectLecturePlan.deleteMany({ where: { subject: dept } });
    await prisma.subjectOffering.deleteMany({ where: { subject: dept } });
    await prisma.lecturePlanVersion.deleteMany({ where: { subject: dept } });
    await prisma.subject.deleteMany({ where: dept });
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { contains: tag } }] } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("creates one universal subject with a default offering and rejects duplicate codes across departments", async () => {
    const code = `${tag}-DS`.toUpperCase();
    const subject = await createSubject(coordA, input(code));
    subjectId = subject.id;
    expect((await listOfferings(admin, offeringListQuerySchema.parse({ subjectId }))).items).toHaveLength(1);
    await expect(createSubject(coordB, input(code.toLowerCase(), deptB))).rejects.toMatchObject({ status: 409 });
  });

  it("reuses the subject across departments and programs without duplicating it", async () => {
    await saveOffering(admin, subjectId, { departmentId: deptB, semester: 2 });
    await saveOffering(admin, subjectId, { departmentId: deptA, programId, semester: 2, academicYear: "2030-31" });
    const page = await listOfferings(admin, offeringListQuerySchema.parse({ subjectId }));
    expect(page.items).toHaveLength(3);
    expect(await prisma.subject.count({ where: { name: { contains: "Data Structures" }, department: { code: { startsWith: tag } } } })).toBe(1);
    await expect(saveOffering(admin, subjectId, { departmentId: deptB, semester: 2 })).rejects.toMatchObject({ status: 409 });
  });

  it("enforces department scope on catalogue writes", async () => {
    await expect(createSubject(coordB, input(`${tag}-X`.toUpperCase(), deptA))).rejects.toMatchObject({ status: 403 });
    await expect(createSubject(student, input(`${tag}-Y`.toUpperCase()))).rejects.toMatchObject({ status: 403 });
  });

  it("versions lecture plans: one draft, immutable published, previous version archived", async () => {
    const v1 = await createVersion(admin, subjectId, createVersionSchema.parse({ title: "Plan v1", topics }));
    expect(v1.version).toBe(1);
    await expect(createVersion(admin, subjectId, createVersionSchema.parse({ title: "Second draft" }))).rejects.toMatchObject({ status: 409 });
    await expect(publishVersion(admin, v1.id, { changeSummary: "Initial plan" })).resolves.toMatchObject({ status: "PUBLISHED" });
    await expect(updateVersion(admin, v1.id, versionContentSchema.parse({ title: "Edited", topics }))).rejects.toMatchObject({ status: 409 });
    await expect(discardDraft(admin, v1.id)).rejects.toMatchObject({ status: 409 });

    const v2 = await createVersion(admin, subjectId, createVersionSchema.parse({ basedOnVersionId: v1.id, changeSummary: "Add graphs" }));
    expect(v2.version).toBe(2);
    expect(v2.topics).toHaveLength(2);
    await updateVersion(admin, v2.id, versionContentSchema.parse({ title: "Plan v2", topics: [...topics, { type: "THEORY", topic: "Graphs" }] }));
    await publishVersion(admin, v2.id, { changeSummary: "Add graphs" });

    const all = await listVersions(admin, subjectId);
    expect(all.map((v) => [v.version, v.status])).toEqual(expect.arrayContaining([[1, "ARCHIVED"], [2, "PUBLISHED"]]));
    expect((await getPublishedTopics(prisma, v1.id, subjectId).catch(() => [])).length).toBeLessThanOrEqual(2);
    // Version 1 keeps its original content after being superseded.
    expect(await prisma.lecturePlanVersionTopic.count({ where: { versionId: v1.id } })).toBe(2);
  });

  it("filters the catalogue to active subjects without a published plan, matching the overview count", async () => {
    const bare = await createSubject(coordA, input(`${tag}-NP`.toUpperCase()));
    const filter = (extra: object = {}) => subjectListQuerySchema.parse({ plan: "none", pageSize: 100, ...extra });
    const listed = await listCatalogue(admin, filter());
    const ids = listed.items.map((s) => s.id);
    expect(ids).toContain(bare.id);
    expect(ids).not.toContain(subjectId);
    expect(listed.total).toBe((await getSubjectOverview(admin)).withoutPublishedPlan);
    expect(listed.items.every((s) => s.publishedVersion === null)).toBe(true);
    expect((await listCatalogue(coordA, filter({ q: tag }))).items.map((s) => s.id)).toEqual([bare.id]);
  });

  it("hides drafts and archived versions from users without edit scope", async () => {
    const draft = await createVersion(admin, subjectId, createVersionSchema.parse({ title: "Plan v3" }));
    const visible = await listVersions(coordB, subjectId);
    expect(visible.every((v) => v.status === "PUBLISHED")).toBe(true);
    await discardDraft(admin, draft.id, confirmed((await previewDraftDeletion(admin, draft.id)).impactToken));
    const next = await createVersion(admin, subjectId, createVersionSchema.parse({ title: "Plan v3 again" }));
    expect(next.version).toBe(3);
    await discardDraft(admin, next.id, confirmed((await previewDraftDeletion(admin, next.id)).impactToken));
  });

  it("archives a published version without replacement", async () => {
    const published = (await listVersions(admin, subjectId)).find((v) => v.status === "PUBLISHED");
    expect(published).toBeDefined();
    await expect(archiveVersion(admin, published!.id)).resolves.toMatchObject({ status: "ARCHIVED" });
    expect((await listVersions(admin, subjectId)).some((v) => v.status === "PUBLISHED")).toBe(false);
  });

  it("reports usage, archives and restores, and refuses to delete a subject with plan history", async () => {
    expect((await getSubjectUsage(prisma, subjectId)).offerings).toBe(3);
    await expect(deleteSubject(admin, subjectId)).rejects.toMatchObject({ status: 409 });
    await expect(archiveSubject(admin, subjectId)).resolves.toMatchObject({ isActive: false });
    const offeringId = (await prisma.subjectOffering.findFirstOrThrow({ where: { subjectId } })).id;
    await expect(archiveOffering(admin, offeringId)).resolves.toBeUndefined();
    await expect(restoreSubject(admin, subjectId)).resolves.toMatchObject({ isActive: true });
    const fresh = await createSubject(admin, input(`${tag}-FRESH`.toUpperCase()));
    await expect(deleteSubject(admin, fresh.id, confirmed((await previewSubjectDeletion(admin, fresh.id)).impactToken))).resolves.toBeUndefined();
  });

  it("resolves subject references and respects authorization", async () => {
    const refs = await getSubjectReferences(admin, subjectId);
    const keys = refs.groups.map((g) => g.key);
    expect(keys).toEqual(expect.arrayContaining(["offerings", "plans"]));
    for (const g of refs.groups) for (const i of g.items) if (i.href) expect(i.href.startsWith("/")).toBe(true);
    await expect(getRoleReferences(student, "FACULTY")).rejects.toMatchObject({ status: 403 });
  });

  it("shows structure references with program and subjects", async () => {
    const refs = await getStructureReferences(admin, "departments", deptA);
    const programs = refs.groups.find((g) => g.key === "programs");
    expect(programs?.count).toBe(1);
  });

  it("lists role assignments only for module managers", async () => {
    const rows = await listRoleAssignments(admin, { role: "EXAMINATION_STAFF", q: tag });
    expect(rows.map((r) => r.userId)).toEqual(expect.arrayContaining([coordA.userId, coordB.userId]));
    await expect(listRoleAssignments(student, {})).rejects.toMatchObject({ status: 403 });
  });
});
