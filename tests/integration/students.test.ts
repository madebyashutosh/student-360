import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import {
  changeAcademicStatus,
  createStudent,
  createStudentSchema,
  getStudentProfile,
  getStudentSummary,
  getStudentTimeline,
  listStudents,
  studentListQuerySchema,
  updateStudent,
  updateStudentSchema,
} from "@/modules/students";
import { createUser, listUsers, performUserAction, removeProfilePhoto, setProfilePhoto } from "@/modules/users";

// Runs against the local database and MinIO; every row carries a run tag and is removed afterwards.
const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `st-${randomUUID().slice(0, 8)}`;
const email = (n: string) => `${tag}.${n}@example.edu`;

async function makeActor(name: string, role: Actor["roles"][number], departmentIds: string[] = []) {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: email(name), emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE" } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role], departmentIds };
  return { user, actor };
}

const studentInput = (n: string, over: Record<string, unknown> = {}) =>
  createStudentSchema.parse({
    name: `Student ${n}`,
    email: email(n),
    admissionNumber: `${tag}-A${n}`,
    institutionalId: `${tag}-I${n}`,
    admissionYear: 2024,
    accountStatus: "PENDING_ACTIVATION",
    ...over,
  });

const photo = () => sharp({ create: { width: 600, height: 600, channels: 3, background: "#456" } }).jpeg().toBuffer();

describe.skipIf(!configured)("student directory (database)", () => {
  let admin: Awaited<ReturnType<typeof makeActor>>;
  let faculty: Awaited<ReturnType<typeof makeActor>>;
  let otherFaculty: Awaited<ReturnType<typeof makeActor>>;
  let deptA: string;
  let programA: string;
  let sectionA: string;
  let deptB: string;
  const ids: Record<string, string> = {};

  beforeAll(async () => {
    await ensureRegistry();
    const a = await prisma.department.create({ data: { name: `${tag} A`, code: `${tag}-A` } });
    const b = await prisma.department.create({ data: { name: `${tag} B`, code: `${tag}-B` } });
    deptA = a.id;
    deptB = b.id;
    programA = (await prisma.program.create({ data: { departmentId: a.id, code: `${tag}-P`, name: `${tag} Program` } })).id;
    sectionA = (await prisma.section.create({ data: { programId: programA, name: "A", admissionYear: 2024 } })).id;
    await prisma.semester.createMany({
      data: [a.id, b.id].flatMap((departmentId) => [1, 2, 3].map((number) => ({ departmentId, number, name: `Semester ${number}` }))),
    });
    admin = await makeActor("admin", "ADMINISTRATOR");
    faculty = await makeActor("faculty", "FACULTY", [deptA]);
    otherFaculty = await makeActor("otherfaculty", "FACULTY", [deptB]);
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ actorLabel: { startsWith: `${tag}.` } }, { targetLabel: { startsWith: `${tag}.` } }] } });
    await prisma.studentAcademicMapping.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.section.deleteMany({ where: { program: { department: { code: { startsWith: tag } } } } });
    await prisma.program.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.semester.deleteMany({ where: { department: { code: { startsWith: tag } } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("creates a user and student profile together and audits it", async () => {
    const { id } = await createStudent(
      admin.actor,
      studentInput("one", {
        departmentId: deptA,
        programId: programA,
        sectionId: sectionA,
        guardian: { name: "G One", relationship: "Father", phone: "+911234567890" },
      }),
    );
    ids.one = id;
    const [user, profile, role, contacts, audit] = await Promise.all([
      prisma.user.findUnique({ where: { id } }),
      prisma.studentProfile.findUnique({ where: { userId: id } }),
      prisma.userRole.findMany({ where: { userId: id } }),
      prisma.guardianContact.count({ where: { studentUserId: id } }),
      prisma.auditLog.count({ where: { targetId: id, action: "STUDENT_CREATED" } }),
    ]);
    expect(user?.email).toBe(email("one"));
    expect(profile?.admissionNumber).toBe(`${tag}-A${"one"}`);
    expect(role.map((r) => r.role)).toEqual(["STUDENT"]);
    expect(contacts).toBe(1);
    expect(audit).toBe(1);
  });

  it("rejects duplicate admission numbers and institutional IDs without leaving partial rows", async () => {
    await expect(
      createStudent(admin.actor, studentInput("dupadm", { admissionNumber: `${tag}-Aone` })),
    ).rejects.toBeInstanceOf(AppError);
    await expect(
      createStudent(admin.actor, studentInput("dupid", { institutionalId: `${tag}-Ione` })),
    ).rejects.toBeInstanceOf(AppError);
    expect(await prisma.user.count({ where: { email: { in: [email("dupadm"), email("dupid")] } } })).toBe(0);
  });

  it("allows staff accounts without a student profile and refuses the student role there", async () => {
    const { id } = await createUser(admin.actor, {
      name: "Staff", email: email("staff"), roles: ["FACULTY"], status: "PENDING_ACTIVATION",
      institutionalId: null, departmentId: null, phone: null,
    });
    expect(await prisma.studentProfile.count({ where: { userId: id } })).toBe(0);
    await expect(
      createUser(admin.actor, {
        name: "X", email: email("fake"), roles: ["STUDENT"], status: "PENDING_ACTIVATION",
        institutionalId: null, departmentId: null, phone: null,
      }),
    ).rejects.toBeInstanceOf(AppError);
  });

  it("lists only students on the Students tab but everyone in All Users", async () => {
    const students = await listStudents(admin.actor, studentListQuerySchema.parse({ q: tag }));
    expect(students.items.map((r) => r.email)).toEqual([email("one")]);
    const users = await listUsers(admin.actor);
    const mine = users.filter((u) => u.email.startsWith(`${tag}.`)).map((u) => u.email);
    expect(mine).toEqual(expect.arrayContaining([email("one"), email("staff"), email("admin")]));
  });

  it("paginates and filters on the server", async () => {
    for (const n of ["two", "three"]) {
      ids[n] = (await createStudent(admin.actor, studentInput(n, { departmentId: deptB, semester: 3 }))).id;
    }
    const page = await listStudents(admin.actor, studentListQuerySchema.parse({ q: tag, size: 25, page: 1, dept: deptB }));
    expect(page.total).toBe(2);
    const small = await listStudents(admin.actor, studentListQuerySchema.parse({ q: tag, size: 10, page: 1, sort: "name", dir: "asc" }));
    expect(small.total).toBe(3);
    const bySemester = await listStudents(admin.actor, studentListQuerySchema.parse({ q: tag, semester: "3" }));
    expect(bySemester.items).toHaveLength(2);
    const none = await listStudents(admin.actor, studentListQuerySchema.parse({ q: tag, academic: "GRADUATED" }));
    expect(none.total).toBe(0);
  });

  it("scopes faculty to their department and lets students see only themselves", async () => {
    const mine = await listStudents(faculty.actor, studentListQuerySchema.parse({ q: tag }));
    expect(mine.items.map((r) => r.email)).toEqual([email("one")]);
    await expect(getStudentProfile(otherFaculty.actor, ids.one)).rejects.toBeInstanceOf(AppError);
    await expect(getStudentProfile(faculty.actor, ids.two)).rejects.toBeInstanceOf(AppError);

    const self: Actor = { userId: ids.two, name: "s", email: email("two"), roles: ["STUDENT"] };
    await expect(getStudentProfile(self, ids.two)).resolves.toBeDefined();
    await expect(getStudentProfile(self, ids.three)).rejects.toBeInstanceOf(AppError);
    await expect(getStudentProfile(self, ids.one)).rejects.toBeInstanceOf(AppError);
    const list = await listStudents(self, studentListQuerySchema.parse({}));
    expect(list.items.map((r) => r.id)).toEqual([ids.two]);
  });

  it("hides guardian details from faculty and audits staff access to them", async () => {
    const view = await getStudentProfile(faculty.actor, ids.one);
    expect(view.contactsVisible).toBe(false);
    expect(view.guardian).toBeNull();
    const full = await getStudentProfile(admin.actor, ids.one);
    expect(full.guardian?.name).toBe("G One");
    expect(await prisma.auditLog.count({ where: { targetId: ids.one, action: "STUDENT_CONTACTS_VIEWED" } })).toBeGreaterThan(0);
    await expect(updateStudent(faculty.actor, ids.one, updateStudentSchema.parse({
      name: "X Y", admissionNumber: `${tag}-Aone`, institutionalId: `${tag}-Ione`, admissionYear: 2024,
    }))).rejects.toBeInstanceOf(AppError);
  });

  it("updates, changes academic status with audit, and keeps summary counts real", async () => {
    await changeAcademicStatus(admin.actor, ids.three, "GRADUATED");
    expect(await prisma.auditLog.count({ where: { targetId: ids.three, action: "STUDENT_ACADEMIC_STATUS_CHANGED" } })).toBe(1);
    await expect(
      updateStudent(admin.actor, ids.one, updateStudentSchema.parse({
        name: "Student one", admissionNumber: `${tag}-Aone`, institutionalId: `${tag}-Itwo`, admissionYear: 2024,
      })),
    ).rejects.toBeInstanceOf(AppError);
    const summary = await getStudentSummary(admin.actor);
    expect(summary.graduated).toBeGreaterThanOrEqual(1);
    expect(summary.total).toBeGreaterThanOrEqual(3);
    const timeline = await getStudentTimeline(admin.actor, ids.three);
    expect(timeline.length).toBeGreaterThanOrEqual(2);
  });

  it("deactivating the account keeps the student profile and contacts", async () => {
    await performUserAction(admin.actor, ids.one, "deactivate");
    expect((await prisma.userProfile.findUnique({ where: { userId: ids.one } }))?.status).toBe("DEACTIVATED");
    expect(await prisma.studentProfile.count({ where: { userId: ids.one } })).toBe(1);
    expect(await prisma.guardianContact.count({ where: { studentUserId: ids.one } })).toBe(1);
  });

  it("uploads, replaces and removes a photo with audit entries and access control", async () => {
    const first = await setProfilePhoto(admin.actor, ids.two, await photo());
    expect(first.image).toContain(`/api/v1/users/${ids.two}/photo`);
    const firstKey = (await prisma.userProfile.findUnique({ where: { userId: ids.two } }))?.photoKey;
    const second = await setProfilePhoto(admin.actor, ids.two, await photo());
    expect(second.image).not.toBe(first.image);
    expect((await prisma.userProfile.findUnique({ where: { userId: ids.two } }))?.photoKey).not.toBe(firstKey);
    await expect(setProfilePhoto(otherFaculty.actor, ids.two, await photo())).rejects.toBeInstanceOf(AppError);
    await expect(setProfilePhoto(admin.actor, ids.two, Buffer.from("not an image"))).rejects.toBeInstanceOf(AppError);

    await removeProfilePhoto(admin.actor, ids.two);
    const user = await prisma.user.findUnique({ where: { id: ids.two } });
    expect(user?.image).toBeNull();
    const actions = (await prisma.auditLog.findMany({ where: { targetId: ids.two, action: { startsWith: "USER_PHOTO" } } })).map((a) => a.action);
    expect(actions.sort()).toEqual(["USER_PHOTO_REMOVED", "USER_PHOTO_REPLACED", "USER_PHOTO_UPLOADED"]);
  });
});
