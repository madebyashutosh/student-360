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
  const existing = new Set((await db.appModule.findMany({ select: { key: true } })).map((m) => m.key));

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

    if (existing.has(def.key)) {
      await db.appModule.update({ where: { key: def.key }, data: fields });
      // Drop permissions for actions the module no longer offers.
      await db.rolePermission.deleteMany({
        where: { moduleKey: def.key, action: { notIn: def.actions } },
      });
      // A core module must never be left disabled.
      if (def.isCore) {
        await db.appModule.update({ where: { key: def.key }, data: { enabled: true } });
      }
      continue;
    }

    await db.appModule.create({ data: { key: def.key, ...fields } });
    const rows = ROLES.flatMap((role) =>
      presetFor(role, def.key).map((action) => ({ role, moduleKey: def.key, action })),
    );
    if (rows.length) await db.rolePermission.createMany({ data: rows, skipDuplicates: true });
  }
}
