import type { Prisma } from "@/generated/prisma/client";
import { MODULE_DEFINITIONS, presetFor } from "./registry";
import { ROLES } from "./shared";

type Db = Prisma.TransactionClient;

/**
 * Makes the database registry match the code definitions. Idempotent.
 * - New modules are inserted enabled, with role preset permissions.
 * - Existing modules get definition fields refreshed; `enabled`, `showInNav`
 *   and stored permissions (administrator-owned) are never overwritten.
 * Takes a client so the seed script and the app share one implementation.
 */
export async function syncModuleRegistry(db: Db): Promise<void> {
  const existing = new Map((await db.appModule.findMany()).map((m) => [m.key, m]));
  const staleCleanup: Prisma.RolePermissionWhereInput[] = [];
  const newRows: Prisma.RolePermissionCreateManyInput[] = [];

  for (const def of MODULE_DEFINITIONS) {
    const fields = {
      name: def.name,
      description: def.description,
      icon: def.icon,
      route: def.route,
      category: def.category,
      sortOrder: def.sortOrder,
      isCore: def.isCore ?? false,
      actions: def.actions,
    };
    const current = existing.get(def.key);

    if (!current) {
      await db.appModule.create({ data: { key: def.key, ...fields } });
      for (const role of ROLES) {
        for (const action of presetFor(role, def.key)) newRows.push({ role, moduleKey: def.key, action });
      }
      continue;
    }

    staleCleanup.push({ moduleKey: def.key, action: { notIn: def.actions } });
    // An action introduced after the module was first stored starts from the role presets; existing choices stay untouched.
    for (const action of def.actions.filter((a) => !current.actions.includes(a))) {
      for (const role of ROLES) if (presetFor(role, def.key).includes(action)) newRows.push({ role, moduleKey: def.key, action });
    }
    // A core module must never be left disabled.
    const reEnable = fields.isCore && !current.enabled;
    const changed = (Object.keys(fields) as (keyof typeof fields)[]).some(
      (k) => JSON.stringify(fields[k]) !== JSON.stringify(current[k]),
    );
    if (changed || reEnable) {
      await db.appModule.update({
        where: { key: def.key },
        data: reEnable ? { ...fields, enabled: true } : fields,
      });
    }
  }

  // Drop permissions for actions a module no longer offers.
  if (staleCleanup.length) await db.rolePermission.deleteMany({ where: { OR: staleCleanup } });
  if (newRows.length) await db.rolePermission.createMany({ data: newRows, skipDuplicates: true });
}
