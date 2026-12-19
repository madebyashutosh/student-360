import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import { holdsPermission, withMentoringScope } from "@/modules/mentoring";
import type { BadgeInput, BadgeUpdateInput, CategoryInput, CategoryUpdateInput } from "./schemas";
import { auditActor } from "./scope";
import { MODULE, type BadgeView, type CategoryView } from "./shared";

const isUnique = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Configuration needs the module's MANAGE action and the dedicated `recognition:configure` grant. */
async function authorizeConfigure(actor: Actor) {
  await authorizeModule(actor, MODULE, "MANAGE");
  if (!holdsPermission(await withMentoringScope(actor), "recognition:configure")) throw AppError.forbidden();
}

const toBadge = (b: { id: string; categoryId: string; name: string; description: string | null; isActive: boolean; sortOrder: number }): BadgeView => ({
  id: b.id,
  categoryId: b.categoryId,
  name: b.name,
  description: b.description,
  isActive: b.isActive,
  sortOrder: b.sortOrder,
});

/**
 * The catalogue. Anyone who can record or read recognition sees the active entries (needed by forms and filters);
 * inactive entries are shown only to those who may configure them.
 */
export async function listCategories(actor: Actor): Promise<CategoryView[]> {
  await authorizeModule(actor, MODULE, "VIEW");
  const scoped = await withMentoringScope(actor);
  if (!holdsPermission(scoped, "recognition:read") && !holdsPermission(scoped, "recognition:write")) throw AppError.forbidden();
  const configurer = holdsPermission(scoped, "recognition:configure");
  const rows = await prisma.recognitionCategory.findMany({
    where: configurer ? undefined : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { badges: { where: configurer ? undefined : { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } },
  });
  return rows.map((c) => ({ id: c.id, code: c.code, name: c.name, description: c.description, isActive: c.isActive, sortOrder: c.sortOrder, badges: c.badges.map(toBadge) }));
}

async function categoryView(id: string): Promise<CategoryView> {
  const c = await prisma.recognitionCategory.findUniqueOrThrow({ where: { id }, include: { badges: { orderBy: [{ sortOrder: "asc" }, { name: "asc" }] } } });
  return { id: c.id, code: c.code, name: c.name, description: c.description, isActive: c.isActive, sortOrder: c.sortOrder, badges: c.badges.map(toBadge) };
}

export async function createCategory(actor: Actor, input: CategoryInput): Promise<CategoryView> {
  await authorizeConfigure(actor);
  try {
    const id = await prisma.$transaction(async (tx) => {
      const created = await tx.recognitionCategory.create({ data: input });
      await recordAudit(tx, { actor: auditActor(actor), action: "RECOGNITION_CATEGORY_SAVED", targetType: "RECOGNITION", targetId: created.id, targetLabel: created.name, summary: "Recognition category created", changes: { code: created.code, isActive: created.isActive } });
      return created.id;
    });
    return categoryView(id);
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("A category with this code or name already exists");
    throw err;
  }
}

export async function updateCategory(actor: Actor, id: string, input: CategoryUpdateInput): Promise<CategoryView> {
  await authorizeConfigure(actor);
  const row = await prisma.recognitionCategory.findUnique({ where: { id } });
  if (!row) throw AppError.notFound("Category not found");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.recognitionCategory.update({ where: { id }, data: input });
      await recordAudit(tx, { actor: auditActor(actor), action: "RECOGNITION_CATEGORY_SAVED", targetType: "RECOGNITION", targetId: id, targetLabel: input.name ?? row.name, summary: "Recognition category updated", changes: { fields: Object.keys(input), isActive: input.isActive ?? row.isActive } });
    });
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("A category with this name already exists");
    throw err;
  }
  return categoryView(id);
}

export async function createBadge(actor: Actor, categoryId: string, input: BadgeInput): Promise<BadgeView> {
  await authorizeConfigure(actor);
  const category = await prisma.recognitionCategory.findUnique({ where: { id: categoryId }, select: { name: true } });
  if (!category) throw AppError.notFound("Category not found");
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.recognitionBadge.create({ data: { ...input, categoryId } });
      await recordAudit(tx, { actor: auditActor(actor), action: "RECOGNITION_BADGE_SAVED", targetType: "RECOGNITION", targetId: created.id, targetLabel: created.name, summary: `Recognition badge created in ${category.name}`, changes: { categoryId, isActive: created.isActive } });
      return toBadge(created);
    });
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("This category already has a badge with this name");
    throw err;
  }
}

export async function updateBadge(actor: Actor, id: string, input: BadgeUpdateInput): Promise<BadgeView> {
  await authorizeConfigure(actor);
  const row = await prisma.recognitionBadge.findUnique({ where: { id } });
  if (!row) throw AppError.notFound("Badge not found");
  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.recognitionBadge.update({ where: { id }, data: input });
      await recordAudit(tx, { actor: auditActor(actor), action: "RECOGNITION_BADGE_SAVED", targetType: "RECOGNITION", targetId: id, targetLabel: updated.name, summary: "Recognition badge updated", changes: { fields: Object.keys(input), isActive: updated.isActive } });
      return toBadge(updated);
    });
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("This category already has a badge with this name");
    throw err;
  }
}
