import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getAuth } from "@/lib/auth/auth";
import { isAccountTokenValid, issueAccountToken } from "@/lib/auth/tokens";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import {
  authorizeModule,
  canAccessModule,
  canAccessPath,
  ensureRegistry,
  getEffectiveAccess,
  getNavigation,
  setModuleState,
  setRolePermission,
} from "@/modules/access";
import { auditQuerySchema, listAuditLogs } from "@/modules/audit";
import { getModuleLiveInfo, getRoleAccessTable, getRoleComparison } from "@/modules/help";
import { createUser, listUsers, performBulkAction, performUserAction, updateUser } from "@/modules/users";

// Runs against the local database (`npm run infra:up` + `npm run db:migrate`). Every row it
// creates carries a unique run tag and is removed afterwards; shared config it touches is restored.
const configured = !!process.env.DATABASE_URL;
const tag = `it-${randomUUID().slice(0, 8)}`;
const email = (name: string) => `${tag}.${name}@example.edu`;
const PASSWORD = "Integration-Pass-1!";

async function makeUser(name: string, role: Actor["roles"][number], status: "ACTIVE" | "SUSPENDED" = "ACTIVE") {
  const user = await prisma.user.create({
    data: { id: randomUUID(), name, email: email(name), emailVerified: true },
  });
  await prisma.userRole.create({ data: { userId: user.id, role } });
  await prisma.userProfile.create({ data: { userId: user.id, status } });
  const actor: Actor = { userId: user.id, name, email: user.email, roles: [role] };
  return { user, actor };
}

describe.skipIf(!configured)("access management (database)", () => {
  let admin: Awaited<ReturnType<typeof makeUser>>;
  let faculty: Awaited<ReturnType<typeof makeUser>>;

  beforeAll(async () => {
    await ensureRegistry();
    admin = await makeUser("admin", "ADMINISTRATOR");
    faculty = await makeUser("faculty", "FACULTY");
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { startsWith: `${tag}.` } } });
    await prisma.auditLog.deleteMany({ where: { actorLabel: { startsWith: `${tag}.` } } });
  });

  it("denies non-administrators access to user management and audit data", async () => {
    await expect(listUsers(faculty.actor)).rejects.toBeInstanceOf(AppError);
    expect(await canAccessModule(faculty.actor, "audit-logs", "VIEW")).toBe(false);
    expect(await canAccessPath(faculty.actor, "/admin/users")).toBe(false);
  });

  it("creates users, rejects duplicates and writes a secret-free audit entry", async () => {
    const input = {
      name: "Created One",
      email: email("created"),
      roles: ["FACULTY" as const],
      status: "PENDING_ACTIVATION" as const,
      institutionalId: null,
      departmentId: null,
      batch: null,
      division: null,
      phone: null,
    };
    const { id } = await createUser(admin.actor, input);
    await expect(createUser(admin.actor, input)).rejects.toMatchObject({ code: "CONFLICT" });

    const entry = await prisma.auditLog.findFirst({ where: { targetId: id, action: "USER_CREATED" } });
    expect(entry?.actorId).toBe(admin.user.id);
    expect(JSON.stringify(entry)).not.toMatch(/password|token|hash/i);

    // New accounts have no usable password, so they cannot sign in until activation.
    await expect(
      getAuth().api.signInEmail({ body: { email: input.email, password: PASSWORD } }),
    ).rejects.toBeDefined();
  });

  it("blocks sign-in for non-active accounts and allows it once active", async () => {
    const created = await getAuth().api.signUpEmail({
      body: { email: email("login"), password: PASSWORD, name: "Login Tester" },
    }).catch(() => null);
    // Self sign-up must not produce a usable account (no profile means fail-closed).
    if (created) {
      await expect(
        getAuth().api.signInEmail({ body: { email: email("login"), password: PASSWORD } }),
      ).rejects.toBeDefined();
    }
    const user = await prisma.user.findUnique({ where: { email: email("login") } });
    if (!user) return;
    await prisma.userProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, status: "ACTIVE" },
      update: { status: "ACTIVE" },
    });
    await expect(
      getAuth().api.signInEmail({ body: { email: email("login"), password: PASSWORD } }),
    ).resolves.toBeDefined();
    expect((await prisma.session.count({ where: { userId: user.id } })) > 0).toBe(true);

    await performUserAction(admin.actor, user.id, "suspend");
    expect(await prisma.session.count({ where: { userId: user.id } })).toBe(0);
    await expect(
      getAuth().api.signInEmail({ body: { email: email("login"), password: PASSWORD } }),
    ).rejects.toBeDefined();
    expect(await prisma.auditLog.count({ where: { targetId: user.id, action: "USER_STATUS_CHANGED" } })).toBeGreaterThan(0);
  });

  it("prevents administrators from locking themselves out", async () => {
    await expect(performUserAction(admin.actor, admin.user.id, "deactivate")).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      updateUser(admin.actor, admin.user.id, {
        name: "admin",
        roles: ["FACULTY"],
        institutionalId: null,
        departmentId: null,
        batch: null,
        division: null,
        phone: null,
      }),
    ).rejects.toBeInstanceOf(AppError);
    const result = await performBulkAction(admin.actor, { ids: [admin.user.id], action: "deactivate" });
    expect(result.succeeded).toBe(0);
    expect(result.failed).toHaveLength(1);
  });

  it("applies module and permission changes immediately and audits them", async () => {
    const attendance = "attendance";
    const before = await prisma.rolePermission.findMany({ where: { role: "FACULTY", moduleKey: attendance } });
    const original = await prisma.appModule.findUniqueOrThrow({ where: { key: attendance } });
    try {
      await setRolePermission(admin.actor, { role: "FACULTY", moduleKey: attendance, actions: ["VIEW", "EDIT"] });
      expect(await canAccessModule(faculty.actor, attendance, "EDIT")).toBe(true);
      expect(await canAccessModule(faculty.actor, attendance, "DELETE")).toBe(false);

      await setRolePermission(admin.actor, { role: "FACULTY", moduleKey: attendance, actions: [] });
      expect(await canAccessModule(faculty.actor, attendance, "VIEW")).toBe(false);

      // A disabled module is unreachable, even for administrators.
      await setRolePermission(admin.actor, { role: "FACULTY", moduleKey: attendance, actions: ["VIEW"] });
      await setModuleState(admin.actor, attendance, { enabled: false });
      await expect(authorizeModule(faculty.actor, attendance, "VIEW")).rejects.toBeInstanceOf(AppError);
      await expect(authorizeModule(admin.actor, attendance, "VIEW")).rejects.toBeInstanceOf(AppError);
      expect((await getNavigation(faculty.actor)).some((n) => n.key === attendance)).toBe(false);

      await expect(setModuleState(admin.actor, "user-management", { enabled: false })).rejects.toMatchObject({
        code: "CONFLICT",
      });
      await expect(
        setRolePermission(admin.actor, { role: "ADMINISTRATOR", moduleKey: attendance, actions: [] }),
      ).rejects.toMatchObject({ code: "CONFLICT" });

      expect(await prisma.auditLog.count({ where: { actorId: admin.user.id, action: "PERMISSION_CHANGED" } })).toBeGreaterThan(0);
      expect(await prisma.auditLog.count({ where: { actorId: admin.user.id, action: "MODULE_DISABLED" } })).toBe(1);
    } finally {
      await prisma.appModule.update({ where: { key: attendance }, data: { enabled: original.enabled } });
      await prisma.rolePermission.deleteMany({ where: { role: "FACULTY", moduleKey: attendance } });
      if (before.length) {
        await prisma.rolePermission.createMany({
          data: before.map((p) => ({ role: p.role, moduleKey: p.moduleKey, action: p.action })),
        });
      }
    }
  });

  it("only permits non-administrators to be managed by administrators for admin roles", async () => {
    const manager = await makeUser("manager", "FACULTY");
    await prisma.rolePermission.createMany({
      data: [
        { role: "FACULTY", moduleKey: "user-management", action: "VIEW" },
        { role: "FACULTY", moduleKey: "user-management", action: "EDIT" },
        { role: "FACULTY", moduleKey: "user-management", action: "MANAGE" },
      ],
      skipDuplicates: true,
    });
    try {
      await expect(performUserAction(manager.actor, admin.user.id, "suspend")).rejects.toBeInstanceOf(AppError);
    } finally {
      await prisma.rolePermission.deleteMany({ where: { role: "FACULTY", moduleKey: "user-management" } });
    }
  });

  it("issues single-purpose account tokens and rejects unknown ones", async () => {
    const token = await issueAccountToken(faculty.user.id, "reset");
    expect(await isAccountTokenValid(token)).toBe(true);
    expect(await isAccountTokenValid("not-a-real-token")).toBe(false);
  });

  describe("help center data", () => {
    it("lists a disabled module with no granted actions", async () => {
      await setModuleState(admin.actor, "attendance", { enabled: false });
      try {
        const row = (await getEffectiveAccess(admin.actor)).find((m) => m.key === "attendance");
        expect(row).toMatchObject({ enabled: false, granted: [] });
      } finally {
        await setModuleState(admin.actor, "attendance", { enabled: true });
      }
    });

    it("restricts the role comparison and other roles' access tables", async () => {
      await expect(getRoleComparison(faculty.actor)).rejects.toBeInstanceOf(AppError);
      await expect(getRoleAccessTable(faculty.actor, "ADMINISTRATOR")).rejects.toBeInstanceOf(AppError);
      await expect(getRoleAccessTable(faculty.actor, "FACULTY")).resolves.toBeDefined();
      await expect(getRoleComparison(admin.actor)).resolves.toBeDefined();
    });

    it("requires VIEW on a module to read its live info", async () => {
      await expect(getModuleLiveInfo(faculty.actor, "audit-logs")).rejects.toBeInstanceOf(AppError);
    });
  });

  describe("audit log pagination", () => {
    const sameInstant = new Date("2031-01-01T00:00:00Z");
    const query = (o: Record<string, unknown>) => auditQuerySchema.parse({ q: `${tag}.page`, pageSize: 10, ...o });

    beforeAll(async () => {
      // 25 entries sharing one timestamp: ordering must still be stable across pages.
      await prisma.auditLog.createMany({
        data: Array.from({ length: 25 }, (_, n) => ({
          actorLabel: `${tag}.page`,
          action: n % 2 ? "USER_UPDATED" : "USER_CREATED",
          targetType: "USER",
          summary: `entry ${n}`,
          createdAt: sameInstant,
        })),
      });
    });

    it("pages without duplicating or skipping records and reports boundaries", async () => {
      const seen: string[] = [];
      for (const page of [1, 2, 3]) {
        const r = await listAuditLogs(admin.actor, query({ page }));
        expect(r.total).toBe(25);
        expect(r.paging).toMatchObject({ page, pageCount: 3, hasPrevious: page > 1, hasNext: page < 3 });
        seen.push(...r.items.map((e) => e.id));
      }
      expect(seen).toHaveLength(25);
      expect(new Set(seen).size).toBe(25);
      const last = await listAuditLogs(admin.actor, query({ page: 3 }));
      expect(last.items).toHaveLength(5);
      expect(last.paging).toMatchObject({ first: 21, last: 25 });
    });

    it("clamps an out-of-range page to the last page", async () => {
      const r = await listAuditLogs(admin.actor, query({ page: 99 }));
      expect(r.paging.page).toBe(3);
      expect(r.items).toHaveLength(5);
    });

    it("applies filters before pagination and supports ascending order", async () => {
      const filtered = await listAuditLogs(admin.actor, query({ action: "USER_UPDATED" }));
      expect(filtered.total).toBe(12);
      expect(filtered.paging.pageCount).toBe(2);
      const desc = await listAuditLogs(admin.actor, query({ page: 1 }));
      const asc = await listAuditLogs(admin.actor, query({ page: 1, order: "asc" }));
      expect(asc.items.map((e) => e.id)).not.toEqual(desc.items.map((e) => e.id));
      const none = await listAuditLogs(admin.actor, query({ q: `${tag}-no-match` }));
      expect(none).toMatchObject({ total: 0, items: [], paging: { page: 1, pageCount: 1, hasNext: false } });
    });

    it("stays restricted to authorized actors", async () => {
      await expect(listAuditLogs(faculty.actor, query({}))).rejects.toBeInstanceOf(AppError);
    });
  });
});
