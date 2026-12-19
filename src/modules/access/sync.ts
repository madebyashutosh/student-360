import type { Prisma } from "@/generated/prisma/client";
import { MODULE_DEFINITIONS, presetFor } from "./registry";
import { ROLES } from "./shared";

type Db = Prisma.TransactionClient;

// Starting catalogues for the recognition and conduct modules. They are inserted only into an empty catalogue, so an
// administrator who renames, deactivates or removes an entry is never overridden by a later sync.
const RECOGNITION_DEFAULTS = [
  { code: "ACADEMIC_EXCELLENCE", name: "Academic Excellence", badges: ["Academic Topper", "Dean's List", "Subject Excellence"] },
  { code: "LEADERSHIP", name: "Leadership and Initiative", badges: ["Student Leader", "Initiative Award"] },
  { code: "INNOVATION", name: "Innovation and Outstanding Contributions", badges: ["Innovation Award", "Outstanding Contribution"] },
  { code: "SPORTS_CULTURAL", name: "Sports and Cultural Achievements", badges: ["Sports Achievement", "Cultural Achievement"] },
  { code: "VOLUNTEERING", name: "Volunteering and Social Contributions", badges: ["Community Volunteer", "Social Impact"] },
  { code: "REPRESENTATION", name: "Institutional Representation", badges: ["Institutional Ambassador", "Represented the Institution"] },
  { code: "DISCIPLINE", name: "Discipline and Punctuality", badges: ["Exemplary Discipline", "Perfect Punctuality"] },
];

const CONDUCT_CATEGORY_DEFAULTS = [
  { code: "REPORTED_INCIDENT", name: "Reported incident" },
  { code: "POLICY_VIOLATION", name: "Institutional policy violation" },
  { code: "EXAMINATION_MISCONDUCT", name: "Examination misconduct" },
  { code: "REPEATED_MISCONDUCT", name: "Repeated misconduct" },
  { code: "OTHER", name: "Other" },
];

async function seedCatalogDefaults(db: Db): Promise<void> {
  if ((await db.recognitionCategory.count()) === 0) {
    for (const [i, c] of RECOGNITION_DEFAULTS.entries()) {
      await db.recognitionCategory.create({
        data: { code: c.code, name: c.name, sortOrder: i, badges: { create: c.badges.map((name, j) => ({ name, sortOrder: j })) } },
      });
    }
  }
  if ((await db.conductCategory.count()) === 0) {
    await db.conductCategory.createMany({ data: CONDUCT_CATEGORY_DEFAULTS.map((c, i) => ({ ...c, sortOrder: i })), skipDuplicates: true });
  }
}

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
  await seedCatalogDefaults(db);
}
