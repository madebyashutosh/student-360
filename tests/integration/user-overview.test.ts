import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { ensureRegistry } from "@/modules/access";
import { getUserOverview, isIncompleteProfile, listUsers } from "@/modules/users";

const configured = !!process.env.DATABASE_URL;
const tag = `uo-${randomUUID().slice(0, 8)}`;

async function makeUser(name: string, role: Actor["roles"][number], status: "ACTIVE" | "PENDING_ACTIVATION" | "SUSPENDED") {
  const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status } });
  return user;
}

describe.skipIf(!configured)("user overview", () => {
  let admin: Actor;

  beforeAll(async () => {
    await ensureRegistry();
    const user = await makeUser("admin", "ADMINISTRATOR", "ACTIVE");
    admin = { userId: user.id, name: "admin", email: user.email, roles: ["ADMINISTRATOR"], departmentIds: [] };
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("denies actors without user-management access", async () => {
    const student = await makeUser("outsider", "STUDENT", "ACTIVE");
    const actor: Actor = { userId: student.id, name: "outsider", email: student.email, roles: ["STUDENT"], departmentIds: [] };
    await expect(getUserOverview(actor)).rejects.toBeInstanceOf(AppError);
  });

  it("counts statuses, roles and student linkage, without treating staff as unlinked", async () => {
    const before = await getUserOverview(admin);
    await makeUser("faculty", "FACULTY", "PENDING_ACTIVATION");
    await makeUser("suspended", "FACULTY", "SUSPENDED");
    await makeUser("unlinked", "STUDENT", "ACTIVE");
    const after = await getUserOverview(admin);

    expect(after.total - before.total).toBe(3);
    expect(after.status.pending - before.status.pending).toBe(1);
    expect(after.status.suspended - before.status.suspended).toBe(1);
    expect(after.status.active - before.status.active).toBe(1);
    const faculty = (o: typeof after) => o.roles.find((r) => r.role === "FACULTY")?.count ?? 0;
    expect(faculty(after) - faculty(before)).toBe(2);
    expect(after.students.accounts - before.students.accounts).toBe(1);
    expect(after.students.linked).toBe(before.students.linked);
    expect(after.trend.at(-1)?.count).toBeGreaterThanOrEqual(3);
  });

  it("keeps the overview count and the All Users incomplete filter in agreement", async () => {
    const dept = await prisma.department.create({ data: { name: `${tag} Dept`, code: `${tag}-D` }, select: { id: true } });
    const make = async (name: string, roles: Actor["roles"], departmentId?: string, studentRecord = false) => {
      const user = await prisma.user.create({ data: { id: randomUUID(), name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
      if (roles.length) await prisma.userRole.createMany({ data: roles.map((role) => ({ userId: user.id, role })) });
      await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId } });
      if (studentRecord) await prisma.studentProfile.create({ data: { userId: user.id, admissionNumber: `${tag}-${name}`, admissionYear: 2024 } });
      return user.id;
    };
    const ids = {
      noRole: await make("norole", [], dept.id),
      facultyNoDept: await make("facnodept", ["FACULTY"]),
      adminNoDept: await make("adminnodept", ["ADMINISTRATOR"]),
      facultyDept: await make("facdept", ["FACULTY"], dept.id),
      studentLinked: await make("stulinked", ["STUDENT"], dept.id, true),
      studentUnlinked: await make("stuunlinked", ["STUDENT"], dept.id),
    };

    const rows = await listUsers(admin);
    const flagged = new Set(rows.filter(isIncompleteProfile).map((u) => u.id));
    expect(flagged.has(ids.noRole)).toBe(true);
    expect(flagged.has(ids.facultyNoDept)).toBe(true);
    expect(flagged.has(ids.adminNoDept)).toBe(false);
    expect(flagged.has(ids.facultyDept)).toBe(false);
    expect(flagged.has(ids.studentLinked)).toBe(false);
    expect(flagged.has(ids.studentUnlinked)).toBe(false);

    const overview = await getUserOverview(admin);
    expect(overview.incompleteProfiles).toBe(flagged.size);

    const facultyOnly = rows.filter((u) => isIncompleteProfile(u) && u.roles.includes("FACULTY")).map((u) => u.id);
    expect(facultyOnly).toContain(ids.facultyNoDept);
    expect(facultyOnly).not.toContain(ids.facultyDept);
  });
});
