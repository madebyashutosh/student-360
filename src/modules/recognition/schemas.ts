import { z } from "zod";
import { dateOnlySchema, paginationSchema, uuidSchema } from "@/lib/validation/common";
import { RECOGNITION_STATUSES } from "./shared";

const text = (max: number) => z.string().trim().min(1, "Required").max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const notFuture = (d: Date) => d.getTime() <= Date.now() + 24 * 60 * 60 * 1000;
const recognitionDate = dateOnlySchema.refine(notFuture, "The recognition date cannot be in the future");

const fields = {
  categoryId: uuidSchema,
  badgeId: uuidSchema.nullable(),
  title: text(150),
  remarks: optionalText(2000),
  recognitionDate,
  issuingDepartmentId: uuidSchema.nullable(),
  issuingAuthority: optionalText(150),
};

/** The student is identified by internal id or by the unique institutional student ID. */
export const recognitionCreateSchema = z
  .object({
    studentId: z.string().min(1).optional(),
    institutionalId: z.string().trim().min(1).max(50).optional(),
    ...fields,
    badgeId: fields.badgeId.optional().default(null),
    remarks: fields.remarks.optional().default(null),
    issuingDepartmentId: fields.issuingDepartmentId.optional().default(null),
    issuingAuthority: fields.issuingAuthority.optional().default(null),
  })
  .superRefine((v, ctx) => {
    if (!v.studentId && !v.institutionalId) ctx.addIssue({ code: "custom", path: ["studentId"], message: "Select a student" });
  });
export type RecognitionCreateInput = z.infer<typeof recognitionCreateSchema>;

export const recognitionUpdateSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type RecognitionUpdateInput = z.infer<typeof recognitionUpdateSchema>;

export const recognitionStatusSchema = z
  .object({ status: z.enum(RECOGNITION_STATUSES), reason: z.string().trim().max(1000).optional() })
  .refine((v) => v.status === "ACTIVE" || (v.reason && v.reason.length >= 3), { path: ["reason"], message: "Give the reason for withdrawing this recognition" });
export type RecognitionStatusInput = z.infer<typeof recognitionStatusSchema>;

export const recognitionListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  studentId: z.string().min(1).optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  categoryId: uuidSchema.optional(),
  badgeId: uuidSchema.optional(),
  year: z.coerce.number().int().min(1990).max(2200).optional(),
  status: z.enum(RECOGNITION_STATUSES).optional(),
});
export type RecognitionListQuery = z.infer<typeof recognitionListSchema>;

export const overviewFilterSchema = z.object({
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  year: z.coerce.number().int().min(1990).max(2200).optional(),
});
export type OverviewFilter = z.infer<typeof overviewFilterSchema>;

const sortOrder = z.coerce.number().int().min(0).max(10_000);

export const categorySchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Use 2–40 letters, digits or underscores, starting with a letter"),
  name: text(100),
  description: optionalText(500).optional().default(null),
  isActive: z.boolean().default(true),
  sortOrder: sortOrder.default(0),
});
export type CategoryInput = z.infer<typeof categorySchema>;
export const categoryUpdateSchema = categorySchema.omit({ code: true }).partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;

export const badgeSchema = z.object({
  name: text(100),
  description: optionalText(500).optional().default(null),
  isActive: z.boolean().default(true),
  sortOrder: sortOrder.default(0),
});
export type BadgeInput = z.infer<typeof badgeSchema>;
export const badgeUpdateSchema = badgeSchema.partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type BadgeUpdateInput = z.infer<typeof badgeUpdateSchema>;
