import { z } from "zod";
import { ACTIONS, ROLES } from "./shared";

export const moduleKeySchema = z.string().min(1).max(64);

export const roleSchema = z.enum(ROLES);

export const actionSchema = z.enum(ACTIONS);

export const updateModuleSchema = z
  .object({
    enabled: z.boolean().optional(),
    showInNav: z.boolean().optional(),
  })
  .refine((v) => v.enabled !== undefined || v.showInNav !== undefined, "Nothing to update");

export const setRolePermissionSchema = z.object({
  role: roleSchema,
  moduleKey: moduleKeySchema,
  actions: z.array(actionSchema).max(ACTIONS.length),
});

export const resetPresetSchema = z.object({
  role: roleSchema,
});

export type UpdateModuleInput = z.infer<typeof updateModuleSchema>;
export type SetRolePermissionInput = z.infer<typeof setRolePermissionSchema>;
