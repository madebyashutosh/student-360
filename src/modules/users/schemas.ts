import { z } from "zod";
import { roleSchema } from "@/modules/access/schemas";

const blankToNull = (v: string | null | undefined) => (v === undefined || v === null || v === "" ? null : v);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .nullish()
    .transform(blankToNull);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254)
  .pipe(z.email("Enter a valid email address"));

const institutionalIdSchema = z
  .string()
  .trim()
  .max(40, "Must be 40 characters or fewer")
  .nullish()
  .transform(blankToNull)
  .refine((v) => v === null || /^[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(v), "Use letters, numbers and . _ / - only");

const phoneSchema = z
  .string()
  .trim()
  .nullish()
  .transform(blankToNull)
  .refine((v) => v === null || /^\+?[0-9 ()-]{7,20}$/.test(v), "Enter a valid phone number");

const profileFields = {
  institutionalId: institutionalIdSchema,
  departmentId: z.string().uuid().nullish().transform(blankToNull),
  batch: optionalText(40),
  division: optionalText(40),
  phone: phoneSchema,
};

type RoleRules = {
  roles?: readonly string[];
  institutionalId?: string | null;
  departmentId?: string | null;
};

/** Role-dependent requirements, shared by create and edit. */
function roleRules(value: RoleRules, ctx: z.RefinementCtx) {
  if (value.roles?.includes("STUDENT") && !value.institutionalId) {
    ctx.addIssue({ code: "custom", path: ["institutionalId"], message: "Required for students" });
  }
  if (value.roles?.includes("HOD_DEAN") && !value.departmentId) {
    ctx.addIssue({ code: "custom", path: ["departmentId"], message: "Required for HoD / Dean" });
  }
}

const rolesSchema = z
  .array(roleSchema)
  .min(1, "Select at least one role")
  .transform((roles) => [...new Set(roles)]);

export const createUserSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the full name").max(120),
    email: emailSchema,
    roles: rolesSchema,
    /** Invited sends an invitation email; pending activation creates the account without one. */
    status: z.enum(["INVITED", "PENDING_ACTIVATION"]).default("INVITED"),
    ...profileFields,
  })
  .superRefine(roleRules);

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(2, "Enter the full name").max(120),
    roles: rolesSchema.optional(),
    ...profileFields,
  })
  .superRefine((value, ctx) => roleRules({ ...value, roles: value.roles }, ctx));

export const userActionSchema = z.object({
  action: z.enum(["activate", "suspend", "deactivate", "reset_password", "revoke_sessions", "resend_invitation"]),
});

export const bulkActionSchema = z
  .object({
    ids: z.array(z.string().min(1)).min(1).max(500),
    action: z.enum(["activate", "deactivate", "assign_role", "resend_invitation"]),
    role: roleSchema.optional(),
  })
  .refine((v) => v.action !== "assign_role" || !!v.role, { path: ["role"], message: "Choose a role" });

export const exportUsersSchema = z.object({ ids: z.array(z.string().min(1)).max(5000).optional() });

export type CreateUserInput = z.infer<typeof createUserSchema>;
export type UpdateUserInput = z.infer<typeof updateUserSchema>;
export type BulkActionInput = z.infer<typeof bulkActionSchema>;
