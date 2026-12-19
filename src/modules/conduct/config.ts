import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { authorizeModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import type { CategoryInput, CategoryUpdateInput } from "./schemas";
import { auditActor, authorizeStaff } from "./scope";
import { MODULE, type CategoryView } from "./shared";

const toView = (c: { id: string; code: string; name: string; description: string | null; isActive: boolean; sortOrder: number }): CategoryView => ({ id: c.id, code: c.code, name: c.name, description: c.description, isActive: c.isActive, sortOrder: c.sortOrder });
const isUnique = (err: unknown) => err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

/** Configuring incident categories needs MANAGE and an all-scope review grant (Administrator). */
async function authorizeConfigure(actor: Actor) {
  await authorizeModule(actor, MODULE, "MANAGE");
  if (!can(actor, "conduct:review", {})) throw AppError.forbidden();
}

/** Active categories for the report form; administrators who configure the catalogue also see inactive ones. */
export async function listConductCategories(actor: Actor): Promise<CategoryView[]> {
  await authorizeStaff(actor);
  const configurer = can(actor, "conduct:review", {});
  const rows = await prisma.conductCategory.findMany({ where: configurer ? undefined : { isActive: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] });
  return rows.map(toView);
}

export async function createConductCategory(actor: Actor, input: CategoryInput): Promise<CategoryView> {
  await authorizeConfigure(actor);
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.conductCategory.create({ data: input });
      await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_CATEGORY_SAVED", targetType: "CONDUCT", targetId: created.id, targetLabel: created.name, summary: "Conduct category created", changes: { code: created.code, isActive: created.isActive } });
      return toView(created);
    });
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("A category with this code or name already exists");
    throw err;
  }
}

export async function updateConductCategory(actor: Actor, id: string, input: CategoryUpdateInput): Promise<CategoryView> {
  await authorizeConfigure(actor);
  const row = await prisma.conductCategory.findUnique({ where: { id } });
  if (!row) throw AppError.notFound("Category not found");
  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.conductCategory.update({ where: { id }, data: input });
      await recordAudit(tx, { actor: auditActor(actor), action: "CONDUCT_CATEGORY_SAVED", targetType: "CONDUCT", targetId: id, targetLabel: updated.name, summary: "Conduct category updated", changes: { fields: Object.keys(input), isActive: updated.isActive } });
      return toView(updated);
    });
  } catch (err) {
    if (isUnique(err)) throw AppError.conflict("A category with this name already exists");
    throw err;
  }
}
