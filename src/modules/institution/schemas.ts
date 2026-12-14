import { z } from "zod";

const uuid = z.string().uuid();
const code = z
  .string()
  .trim()
  .min(2, "Code must be at least 2 characters")
  .max(20)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Use letters, numbers, dot, dash or underscore")
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(2, "Enter a name").max(120);
const description = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => v || null);
const year = z.coerce.number().int().min(1950, "Enter a valid year").max(2200, "Enter a valid year");
const optionalYear = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
  .refine((v) => v === null || (Number.isInteger(v) && v >= 1950 && v <= 2200), "Enter a valid year");

/** Generic bound only; which semesters exist is configuration, validated against the database. */
export const semesterNumber = z.coerce.number().int().min(1, "Enter a valid semester").max(99, "Enter a valid semester");

export const schoolSchema = z.object({ code, name, description });
export const departmentSchema = z.object({ schoolId: uuid, code, name, description });

export const programSchema = z.object({ departmentId: uuid, code, name, description });
export const updateProgramSchema = programSchema.omit({ departmentId: true });

const batchFields = {
  programId: z.preprocess((v) => (v === "" ? null : v), z.union([uuid, z.null()]).optional()),
  name: z.string().trim().min(1, "Enter a batch name").max(40),
  admissionYear: year,
  startYear: optionalYear,
  expectedEndYear: optionalYear,
  status: z.enum(["ACTIVE", "COMPLETED"]).default("ACTIVE"),
};
const yearOrder = (v: { startYear: number | null; expectedEndYear: number | null }, ctx: z.RefinementCtx) => {
  if (v.startYear !== null && v.expectedEndYear !== null && v.expectedEndYear < v.startYear) {
    ctx.addIssue({ code: "custom", path: ["expectedEndYear"], message: "Completion year cannot be before the start year" });
  }
};
export const batchSchema = z.object({ departmentId: uuid, ...batchFields }).superRefine(yearOrder);
export const updateBatchSchema = z.object(batchFields).superRefine(yearOrder);

export const divisionSchema = z.object({ batchId: uuid, name: z.string().trim().min(1, "Enter a division name").max(40) });
export const updateDivisionSchema = z.object({ name: divisionSchema.shape.name });

export const semesterSchema = z
  .object({
    departmentId: uuid,
    /** Either one semester number, or `count` to add that many semesters after the highest existing one. */
    number: z.coerce.number().int().min(1).max(99).optional(),
    count: z.coerce.number().int().min(1).max(30).optional(),
    name: z.string().trim().max(60).optional(),
  })
  .refine((v) => (v.number === undefined) !== (v.count === undefined), { message: "Give a semester number, or how many to add", path: ["number"] });
export const updateSemesterSchema = z.object({ name: z.string().trim().min(1, "Enter a display name").max(60) });

export const activeSchema = z.object({ isActive: z.boolean() });

export const listQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  schoolId: uuid.optional().catch(undefined),
  departmentId: uuid.optional().catch(undefined),
  batchId: uuid.optional().catch(undefined),
  programId: uuid.optional().catch(undefined),
  status: z.enum(["active", "inactive"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  size: z.coerce.number().int().min(1).max(100).default(25).catch(25),
});

export type SchoolInput = z.infer<typeof schoolSchema>;
export type DepartmentInput = z.infer<typeof departmentSchema>;
export type ProgramInput = z.infer<typeof programSchema>;
export type UpdateProgramInput = z.infer<typeof updateProgramSchema>;
export type BatchInput = z.infer<typeof batchSchema>;
export type UpdateBatchInput = z.infer<typeof updateBatchSchema>;
export type DivisionInput = z.infer<typeof divisionSchema>;
export type SemesterInput = z.infer<typeof semesterSchema>;
export type StructureListQuery = z.infer<typeof listQuerySchema>;
