import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, canAccessPath, ensureRegistry, getNavigation, type Role } from "@/modules/access";
import { listCalendars } from "@/modules/academic-operations";

const configured = !!process.env.DATABASE_URL && !!process.env.STORAGE_ENDPOINT;
const tag = `ac-${randomUUID().slice(0, 8)}`;

describe.skipIf(!configured)("Academic Coordinator default access (database)", () => {
  const actors = {} as Record<string, Actor>;
  let departmentId: string;

  async function make(name: string, role: Role): Promise<Actor> {
    const user = await prisma.user.create({ data: { id: randomUUID(), name: name, email: `${tag}.${name}@example.edu`, emailVerified: true } });
    await prisma.userRole.create({ data: { userId: user.id, role } });
    await prisma.userProfile.create({ data: { userId: user.id, status: "ACTIVE", departmentId } });
    return { userId: user.id, name, email: user.email, roles: [role], departmentIds: [departmentId] };
  }

  beforeAll(async () => {
    await ensureRegistry();
    departmentId = (await prisma.department.create({ data: { name: `${tag} D`, code: `${tag}-D` } })).id;
    actors.coordinator = await make("coordinator", "ACADEMIC_COORDINATOR");
    actors.exam = await make("exam", "EXAMINATION_STAFF");
    actors.mentor = await make("mentor", "MENTOR");
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.department.deleteMany({ where: { code: { startsWith: tag } } });
  });

  it("lets a newly assigned coordinator open and manage Academic Operations, in the sidebar and on the server", async () => {
    for (const action of ["VIEW", "CREATE", "EDIT", "MANAGE"] as const) expect(await canAccessModule(actors.coordinator, "academic-operations", action)).toBe(true);
    await expect(authorizeModule(actors.coordinator, "academic-operations", "VIEW")).resolves.toBeUndefined();
    expect(await canAccessPath(actors.coordinator, "/academic-operations/calendar")).toBe(true);
    const nav = await getNavigation(actors.coordinator);
    expect(nav.map((n) => n.route)).toEqual(expect.arrayContaining(["/academic-operations", "/academic-operations/calendar"]));
    await expect(listCalendars(actors.coordinator)).resolves.toBeDefined();
  });

  it("applies to the seeded coordinator as well", async () => {
    const rows = await prisma.rolePermission.findMany({ where: { role: "ACADEMIC_COORDINATOR", moduleKey: "academic-operations" }, select: { action: true } });
    expect(rows.map((r) => r.action).sort()).toEqual(["APPROVE", "CREATE", "EDIT", "MANAGE", "VIEW"]);
  });

  it("does not widen the coordinator's access to administration or audit", async () => {
    for (const key of ["user-management", "module-management", "audit-logs"]) expect(await canAccessModule(actors.coordinator, key, "VIEW"), key).toBe(false);
  });

  it("denies users without the permission in both sidebar and backend", async () => {
    for (const who of ["exam", "mentor"]) {
      const actor = actors[who];
      expect(await canAccessModule(actor, "academic-operations", "VIEW"), who).toBe(false);
      await expect(authorizeModule(actor, "academic-operations", "VIEW")).rejects.toMatchObject({ status: 403 });
      expect((await getNavigation(actor)).some((n) => n.route.startsWith("/academic-operations")), who).toBe(false);
      await expect(listCalendars(actor)).rejects.toMatchObject({ status: 403 });
    }
  });
});
