import { randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { accountLink, logDevLink, sendEmail } from "@/lib/email";
import { invitationEmail, passwordResetEmail } from "@/lib/email/templates";
import { issueAccountToken, unusablePasswordHash } from "@/lib/auth/tokens";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule, canAccessModule, describeRoleAccess, ROLE_META } from "@/modules/access";
import { recordAudit } from "@/modules/audit";
import { assertDepartmentUsable } from "@/modules/institution";
import { usersToCsv } from "./csv";
import type { BulkActionInput, CreateUserInput, UpdateUserInput } from "./schemas";
import type {
  AccountStatus,
  BulkResult,
  DepartmentOption,
  Role,
  UserAction,
  UserRow,
} from "./shared";

const MODULE = "user-management";
const LIST_LIMIT = 2000;

const userInclude = {
  roles: { select: { role: true } },
  profile: { include: { department: { select: { id: true, name: true, code: true } } } },
  studentProfile: { select: { batch: true, division: true } },
} satisfies Prisma.UserInclude;

type UserWithProfile = Prisma.UserGetPayload<{ include: typeof userInclude }>;

function toRow(u: UserWithProfile): UserRow {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    image: u.image,
    institutionalId: u.profile?.institutionalId ?? null,
    roles: u.roles.map((r) => r.role),
    department: u.profile?.department ?? null,
    batch: u.studentProfile?.batch ?? u.profile?.batch ?? null,
    division: u.studentProfile?.division ?? u.profile?.division ?? null,
    phone: u.profile?.phone ?? null,
    status: u.profile?.status ?? "PENDING_ACTIVATION",
    lastLoginAt: u.profile?.lastLoginAt ?? null,
    createdAt: u.createdAt,
    isStudentRecord: !!u.studentProfile,
  };
}

const auditActor = (actor: Actor) => ({ id: actor.userId, label: actor.email });
const isAdmin = (roles: readonly Role[]) => roles.includes("ADMINISTRATOR");

/** Only administrators may grant, remove or manage the Administrator role / accounts. */
function assertMayTouchAdministrators(actor: Actor, ...roleSets: (readonly Role[])[]) {
  if (roleSets.some(isAdmin) && !isAdmin(actor.roles)) {
    throw AppError.forbidden("Only administrators can manage administrator accounts");
  }
}

type Tx = Prisma.TransactionClient;

async function otherActiveAdmins(tx: Tx, excludeUserId: string): Promise<number> {
  return tx.user.count({
    where: {
      id: { not: excludeUserId },
      profile: { status: "ACTIVE" },
      roles: { some: { role: "ADMINISTRATOR" } },
    },
  });
}

/** Blocks changes that would leave the platform without an active administrator. */
async function assertNotLastAdmin(tx: Tx, target: { id: string; roles: Role[]; status: AccountStatus }, what: string) {
  if (isAdmin(target.roles) && target.status === "ACTIVE" && (await otherActiveAdmins(tx, target.id)) === 0) {
    throw AppError.conflict(`You cannot ${what} the last active administrator`);
  }
}

/** Serializable so two concurrent changes cannot both pass the last-administrator check. */
async function serializable<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
  try {
    return await prisma.$transaction(fn, { isolationLevel: "Serializable" });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2034") throw AppError.conflict("The change conflicted with another update. Please retry.");
      if (err.code === "P2002") throw AppError.conflict("A user with that email or institutional ID already exists");
    }
    throw err;
  }
}

async function loadTarget(tx: Tx, id: string): Promise<UserWithProfile> {
  const user = await tx.user.findUnique({ where: { id }, include: userInclude });
  if (!user) throw AppError.notFound("User not found");
  return user;
}

// ---------- reads ----------

export async function listUsers(actor: Actor): Promise<UserRow[]> {
  await authorizeModule(actor, MODULE, "VIEW");
  const users = await prisma.user.findMany({
    include: userInclude,
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
  });
  return users.map(toRow);
}

/** Total accounts and total student records, for the tab labels. */
export async function countUsers(actor: Actor): Promise<{ users: number; students: number }> {
  await authorizeModule(actor, MODULE, "VIEW");
  const [users, students] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { studentProfile: { isNot: null }, roles: { some: { role: "STUDENT" } } } }),
  ]);
  return { users, students };
}

export async function listDepartments(actor: Actor): Promise<DepartmentOption[]> {
  await authorizeModule(actor, MODULE, "VIEW");
  return prisma.department.findMany({ where: { isActive: true }, select: { id: true, name: true, code: true }, orderBy: { name: "asc" } });
}

export async function getUserDetail(actor: Actor, id: string) {
  await authorizeModule(actor, MODULE, "VIEW");
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!user) throw AppError.notFound("User not found");
  const row = toRow(user);

  const [sessions, modules, activity] = await Promise.all([
    prisma.session.findMany({
      where: { userId: id, expiresAt: { gt: new Date() } },
      select: { id: true, createdAt: true, expiresAt: true, ipAddress: true, userAgent: true },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    describeRoleAccess(row.roles),
    // Activity visibility follows audit-log access; without it the tab is simply empty.
    (await canAccessModule(actor, "audit-logs", "VIEW"))
      ? prisma.auditLog.findMany({
          where: { OR: [{ targetType: "USER", targetId: id }, { actorId: id }] },
          select: { id: true, action: true, actorLabel: true, summary: true, createdAt: true },
          orderBy: { createdAt: "desc" },
          take: 25,
        })
      : Promise.resolve([]),
  ]);

  return {
    user: row,
    activatedAt: user.profile?.activatedAt ?? null,
    invitedAt: user.profile?.invitedAt ?? null,
    sessions,
    modules,
    activity,
  };
}

export type UserDetail = Awaited<ReturnType<typeof getUserDetail>>;

export async function exportUsers(actor: Actor, ids?: string[]): Promise<string> {
  await authorizeModule(actor, MODULE, "EXPORT");
  const users = await prisma.user.findMany({
    where: ids ? { id: { in: ids } } : undefined,
    include: userInclude,
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
  });
  return usersToCsv(users.map(toRow));
}

// ---------- emails ----------

export async function sendInvitationEmail(user: { id: string; email: string; name: string }) {
  const token = await issueAccountToken(user.id, "invite");
  const url = accountLink("/reset-password", token);
  logDevLink("Invitation", url);
  return sendEmail({ to: user.email, ...invitationEmail({ name: user.name, url }) });
}

export async function sendResetEmail(user: { id: string; email: string; name: string }) {
  const token = await issueAccountToken(user.id, "reset");
  const url = accountLink("/reset-password", token);
  logDevLink("Password reset", url);
  return sendEmail({ to: user.email, ...passwordResetEmail({ name: user.name, url, byAdmin: true }) });
}

// ---------- writes ----------

export async function createUser(actor: Actor, input: CreateUserInput): Promise<{ id: string }> {
  await authorizeModule(actor, MODULE, "CREATE");
  assertMayTouchAdministrators(actor, input.roles);
  if (input.roles.includes("STUDENT")) {
    throw AppError.validation("Create students from the Student directory so a student profile is created with the account");
  }

  const duplicate = await prisma.user.findFirst({
    where: {
      OR: [
        { email: input.email },
        ...(input.institutionalId ? [{ profile: { institutionalId: input.institutionalId } }] : []),
      ],
    },
    select: { email: true },
  });
  if (duplicate) {
    throw AppError.conflict(
      duplicate.email === input.email
        ? "A user with this email already exists"
        : "This institutional ID is already assigned",
    );
  }
  if (input.departmentId) await assertDepartmentUsable(prisma, input.departmentId);

  const id = randomUUID();
  const passwordHash = await unusablePasswordHash();
  await serializable(async (tx) => {
    await tx.user.create({
      data: {
        id,
        name: input.name,
        email: input.email,
        accounts: { create: { id: randomUUID(), accountId: id, providerId: "credential", password: passwordHash } },
        roles: { create: input.roles.map((role) => ({ role })) },
        profile: {
          create: {
            status: input.status,
            institutionalId: input.institutionalId,
            departmentId: input.departmentId,
            batch: input.batch,
            division: input.division,
            phone: input.phone,
            invitedAt: input.status === "INVITED" ? new Date() : null,
          },
        },
      },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_CREATED",
      targetType: "USER",
      targetId: id,
      targetLabel: input.email,
      summary: `Created user ${input.email} (${input.roles.map((r) => ROLE_META[r].label).join(", ")})`,
      changes: { roles: input.roles, status: input.status, departmentId: input.departmentId },
    });
  });

  if (input.status === "INVITED") await sendInvitationEmail({ id, email: input.email, name: input.name });
  return { id };
}

export async function updateUser(actor: Actor, id: string, input: UpdateUserInput): Promise<void> {
  await authorizeModule(actor, MODULE, "EDIT");

  if (input.departmentId) {
    const exists = await prisma.department.count({ where: { id: input.departmentId } });
    if (!exists) throw AppError.validation("Department not found");
    // Keeping an existing (since deactivated) department is fine; assigning one is not.
    const held = await prisma.userProfile.findUnique({ where: { userId: id }, select: { departmentId: true } });
    if (held?.departmentId !== input.departmentId) await assertDepartmentUsable(prisma, input.departmentId);
  }
  if (input.institutionalId) {
    const clash = await prisma.userProfile.findFirst({
      where: { institutionalId: input.institutionalId, userId: { not: id } },
      select: { userId: true },
    });
    if (clash) throw AppError.conflict("This institutional ID is already assigned");
  }

  await serializable(async (tx) => {
    const target = await loadTarget(tx, id);
    const current = toRow(target);
    assertMayTouchAdministrators(actor, current.roles, input.roles ?? []);

    const nextRoles = input.roles ?? current.roles;
    // The Student role belongs to a StudentProfile: it cannot be granted or removed from an account screen.
    if (nextRoles.includes("STUDENT") !== current.roles.includes("STUDENT")) {
      throw AppError.validation("The Student role is managed from the Student directory");
    }
    if (current.isStudentRecord) {
      // Academic and institutional data is edited in the Student directory; only account fields change here.
      input = {
        ...input,
        institutionalId: current.institutionalId,
        departmentId: current.department?.id ?? null,
        batch: current.batch,
        division: current.division,
      };
    }
    // Role rules must also hold against stored values when only part of the profile is edited.
    if (nextRoles.includes("STUDENT") && !input.institutionalId) {
      throw AppError.validation("Institutional ID is required for students");
    }
    if (nextRoles.includes("HOD_DEAN") && !input.departmentId) {
      throw AppError.validation("Department is required for HoD / Dean");
    }

    const removed = current.roles.filter((r) => !nextRoles.includes(r));
    const added = nextRoles.filter((r) => !current.roles.includes(r));
    if (removed.includes("ADMINISTRATOR")) {
      if (id === actor.userId) throw AppError.conflict("You cannot remove your own administrator role");
      await assertNotLastAdmin(tx, current, "remove the administrator role from");
    }

    await tx.user.update({ where: { id }, data: { name: input.name } });
    await tx.userProfile.upsert({
      where: { userId: id },
      create: {
        userId: id,
        institutionalId: input.institutionalId,
        departmentId: input.departmentId,
        batch: input.batch,
        division: input.division,
        phone: input.phone,
      },
      update: {
        institutionalId: input.institutionalId,
        departmentId: input.departmentId,
        batch: input.batch,
        division: input.division,
        phone: input.phone,
      },
    });

    const before = {
      name: current.name,
      institutionalId: current.institutionalId,
      departmentId: current.department?.id ?? null,
      batch: current.batch,
      division: current.division,
      phone: current.phone,
    };
    const after = {
      name: input.name,
      institutionalId: input.institutionalId,
      departmentId: input.departmentId,
      batch: input.batch,
      division: input.division,
      phone: input.phone,
    };
    const changed = (Object.keys(after) as (keyof typeof after)[]).filter((k) => before[k] !== after[k]);
    if (changed.length) {
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "USER_UPDATED",
        targetType: "USER",
        targetId: id,
        targetLabel: current.email,
        summary: `Updated ${changed.join(", ")} for ${current.email}`,
        changes: { before: pick(before, changed), after: pick(after, changed) },
      });
    }

    if (removed.length || added.length) {
      if (nextRoles.length === 0) throw AppError.validation("A user needs at least one role");
      await tx.userRole.deleteMany({ where: { userId: id, role: { in: removed } } });
      if (added.length) await tx.userRole.createMany({ data: added.map((role) => ({ userId: id, role })) });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "USER_ROLES_CHANGED",
        targetType: "USER",
        targetId: id,
        targetLabel: current.email,
        summary: `Roles for ${current.email}: ${nextRoles.map((r) => ROLE_META[r].label).join(", ")}`,
        changes: { before: current.roles, after: nextRoles },
      });
    }
  });
}

function pick<T extends object>(obj: T, keys: (keyof T)[]) {
  return Object.fromEntries(keys.map((k) => [k, obj[k]]));
}

async function applyStatus(actor: Actor, id: string, to: "ACTIVE" | "SUSPENDED" | "DEACTIVATED") {
  const invite = await serializable(async (tx) => {
    const target = await loadTarget(tx, id);
    const row = toRow(target);
    assertMayTouchAdministrators(actor, row.roles);

    if (to !== "ACTIVE") {
      if (id === actor.userId) throw AppError.conflict("You cannot disable your own account");
      await assertNotLastAdmin(tx, row, "disable");
    }

    // A user who never set a password cannot be "active": activating sends an invitation instead.
    const needsInvite = to === "ACTIVE" && !target.profile?.activatedAt;
    const next: AccountStatus = needsInvite ? "INVITED" : to;
    if (row.status === next) return null;

    await tx.userProfile.upsert({
      where: { userId: id },
      create: { userId: id, status: next, invitedAt: needsInvite ? new Date() : null },
      update: { status: next, ...(needsInvite ? { invitedAt: new Date() } : {}) },
    });
    if (next === "SUSPENDED" || next === "DEACTIVATED") await tx.session.deleteMany({ where: { userId: id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_STATUS_CHANGED",
      targetType: "USER",
      targetId: id,
      targetLabel: row.email,
      summary: `${row.email}: ${row.status} → ${next}`,
      changes: { before: row.status, after: next },
    });
    return needsInvite ? { id, email: row.email, name: row.name } : null;
  });

  if (invite) await sendInvitationEmail(invite);
}

async function resendInvitation(actor: Actor, id: string) {
  const user = await serializable(async (tx) => {
    const target = await loadTarget(tx, id);
    const row = toRow(target);
    assertMayTouchAdministrators(actor, row.roles);
    if (target.profile?.activatedAt || (row.status !== "INVITED" && row.status !== "PENDING_ACTIVATION")) {
      throw AppError.conflict("Only users who have not yet set a password can be invited");
    }
    await tx.userProfile.update({ where: { userId: id }, data: { status: "INVITED", invitedAt: new Date() } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_INVITATION_SENT",
      targetType: "USER",
      targetId: id,
      targetLabel: row.email,
      summary: `Sent invitation to ${row.email}`,
    });
    return { id, email: row.email, name: row.name };
  });
  await sendInvitationEmail(user);
}

async function triggerPasswordReset(actor: Actor, id: string) {
  const user = await serializable(async (tx) => {
    const target = await loadTarget(tx, id);
    const row = toRow(target);
    assertMayTouchAdministrators(actor, row.roles);
    if (row.status !== "ACTIVE") throw AppError.conflict("Password reset is only available for active accounts");
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_PASSWORD_RESET_REQUESTED",
      targetType: "USER",
      targetId: id,
      targetLabel: row.email,
      summary: `Started a password reset for ${row.email}`,
    });
    return { id, email: row.email, name: row.name };
  });
  await sendResetEmail(user);
}

async function revokeSessions(actor: Actor, id: string): Promise<number> {
  if (id === actor.userId) throw AppError.conflict("Use Sign out to end your own session");
  return serializable(async (tx) => {
    const row = toRow(await loadTarget(tx, id));
    assertMayTouchAdministrators(actor, row.roles);
    const { count } = await tx.session.deleteMany({ where: { userId: id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_SESSIONS_REVOKED",
      targetType: "USER",
      targetId: id,
      targetLabel: row.email,
      summary: `Revoked ${count} active session(s) for ${row.email}`,
      changes: { revoked: count },
    });
    return count;
  });
}

export async function performUserAction(actor: Actor, id: string, action: UserAction): Promise<{ revoked?: number }> {
  await authorizeModule(actor, MODULE, "EDIT");
  switch (action) {
    case "activate":
      await applyStatus(actor, id, "ACTIVE");
      return {};
    case "suspend":
      await applyStatus(actor, id, "SUSPENDED");
      return {};
    case "deactivate":
      await applyStatus(actor, id, "DEACTIVATED");
      return {};
    case "resend_invitation":
      await resendInvitation(actor, id);
      return {};
    case "reset_password":
      await triggerPasswordReset(actor, id);
      return {};
    case "revoke_sessions":
      return { revoked: await revokeSessions(actor, id) };
  }
}

async function assignRole(actor: Actor, id: string, role: Role) {
  assertMayTouchAdministrators(actor, [role]);
  await serializable(async (tx) => {
    const row = toRow(await loadTarget(tx, id));
    assertMayTouchAdministrators(actor, row.roles);
    if (row.roles.includes(role)) return;
    if (role === "STUDENT") throw AppError.validation("The Student role is managed from the Student directory");
    if (role === "HOD_DEAN" && !row.department) throw AppError.validation("Department is required for HoD / Dean");
    await tx.userRole.create({ data: { userId: id, role } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "USER_ROLES_CHANGED",
      targetType: "USER",
      targetId: id,
      targetLabel: row.email,
      summary: `Added role ${ROLE_META[role].label} to ${row.email}`,
      changes: { before: row.roles, after: [...row.roles, role] },
    });
  });
}

/** Applies one action per user sequentially so safeguards hold across the whole batch. */
export async function performBulkAction(actor: Actor, input: BulkActionInput): Promise<BulkResult> {
  await authorizeModule(actor, MODULE, "EDIT");
  const users = await prisma.user.findMany({
    where: { id: { in: input.ids } },
    select: { id: true, email: true },
  });
  const result: BulkResult = { succeeded: 0, failed: [] };

  for (const user of users) {
    try {
      switch (input.action) {
        case "activate":
          await applyStatus(actor, user.id, "ACTIVE");
          break;
        case "deactivate":
          await applyStatus(actor, user.id, "DEACTIVATED");
          break;
        case "resend_invitation":
          await resendInvitation(actor, user.id);
          break;
        case "assign_role":
          if (!input.role) throw AppError.validation("Choose a role");
          await assignRole(actor, user.id, input.role);
          break;
      }
      result.succeeded += 1;
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      result.failed.push({ id: user.id, label: user.email, reason: err.message });
    }
  }
  return result;
}

const USER_HISTORY_ACTIONS = ["USER_CREATED", "USER_UPDATED", "USER_STATUS_CHANGED", "USER_ROLES_CHANGED", "USER_INVITATION_SENT", "USER_PASSWORD_RESET_REQUESTED", "USER_SESSIONS_REVOKED", "USER_PHOTO_UPLOADED", "USER_PHOTO_REPLACED", "USER_PHOTO_REMOVED"];

/** Account changes (not sign-ins), for everyone or one user. */
export async function listUserHistory(actor: Actor, userId?: string, limit = 100) {
  await authorizeModule(actor, MODULE, "VIEW");
  return prisma.auditLog.findMany({
    where: { action: { in: USER_HISTORY_ACTIONS }, ...(userId ? { targetId: userId } : {}) },
    select: { id: true, action: true, actorId: true, actorLabel: true, targetType: true, targetId: true, targetLabel: true, summary: true, changes: true, createdAt: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: limit,
  });
}
