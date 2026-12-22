import { z } from "zod";
import { emailSchema } from "@/modules/users/schemas";
import { ACADEMIC_STATUSES, GENDERS, STUDENT_PAGE_SIZES, STUDENT_SORT_KEYS } from "./shared";

const text = (max: number) =>
  z.string().trim().max(max, `Must be ${max} characters or fewer`).nullish().transform((v) => (v ? v : null));

const phone = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\+?[0-9 ()-]{7,20}$/.test(v), "Enter a valid phone number");

const optionalEmail = z
  .string()
  .trim()
  .toLowerCase()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || z.email().safeParse(v).success, "Enter a valid email address");

const optionalDate = z
  .string()
  .trim()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)), "Enter a valid date");

const identifier = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(40, "Must be 40 characters or fewer")
    .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Use letters, numbers and . _ / - only");

const uuidOrNull = z
  .string()
  .nullish()
  .transform((v) => (v ? v : null))
  .refine((v) => v === null || z.uuid().safeParse(v).success, "Invalid selection");

const contact = z
  .object({
    name: text(120),
    relationship: text(60),
    phone,
    email: optionalEmail,
  })
  .nullish()
  .transform((c) => (c && (c.name || c.relationship || c.phone || c.email) ? c : null))
  .superRefine((c, ctx) => {
    if (!c) return;
    for (const field of ["name", "relationship", "phone"] as const) {
      if (!c[field]) ctx.addIssue({ code: "custom", path: [field], message: "Required when adding this contact" });
    }
  });

const currentYear = new Date().getFullYear();

const studentFields = {
  name: z.string().trim().min(2, "Enter the full name").max(120),
  dateOfBirth: optionalDate,
  gender: z.enum(GENDERS).nullish().transform((v) => v ?? null),
  personalEmail: optionalEmail,
  phone,
  admissionNumber: identifier("Admission number"),
  institutionalId: identifier("Institutional student ID"),
  admissionYear: z.coerce.number().int().min(1990, "Enter a valid year").max(currentYear + 1, "Enter a valid year"),
  admissionDate: optionalDate,
  departmentId: uuidOrNull,
  /** Program is implied by the section; accepted so the form can validate the pair. */
  programId: uuidOrNull,
  sectionId: uuidOrNull,
  semester: z
    .union([z.string(), z.number(), z.null()])
    .optional()
    .transform((v) => (v === "" || v === null || v === undefined ? null : Number(v)))
    .refine((v) => v === null || (Number.isInteger(v) && v >= 1 && v <= 99), "Enter a valid semester"),
  academicStatus: z.enum(ACADEMIC_STATUSES).default("ACTIVE"),
  guardian: contact,
  emergency: contact,
};

export const createStudentSchema = z.object({
  ...studentFields,
  /** Login email: used only to sign in. Distinct from `personalEmail`. */
  email: emailSchema,
  /** Invited sends the setup email; pending activation creates the account without one. */
  accountStatus: z.enum(["INVITED", "PENDING_ACTIVATION"]).default("INVITED"),
});

export const updateStudentSchema = z.object(studentFields);

export const changeAcademicStatusSchema = z.object({ academicStatus: z.enum(ACADEMIC_STATUSES) });

const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(",").map((s) => s.trim()).filter(Boolean) : []));

export const studentListQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  school: z.string().optional(),
  dept: z.string().optional(),
  program: z.string().optional(),
  section: z.string().optional(),
  semester: z.coerce.number().int().min(1).max(99).optional().catch(undefined),
  year: z.coerce.number().int().optional().catch(undefined),
  academic: csv,
  account: csv,
  /** "1" limits the list to incomplete profiles (same definition as the summary count). */
  incomplete: z.literal("1").optional().catch(undefined),
  sort: z.enum(STUDENT_SORT_KEYS).default("createdAt").catch("createdAt"),
  dir: z.enum(["asc", "desc"]).default("desc").catch("desc"),
  page: z.coerce.number().int().min(1).default(1).catch(1),
  size: z.coerce
    .number()
    .int()
    .refine((n) => (STUDENT_PAGE_SIZES as readonly number[]).includes(n))
    .default(25)
    .catch(25),
});

export type CreateStudentInput = z.infer<typeof createStudentSchema>;
export type UpdateStudentInput = z.infer<typeof updateStudentSchema>;
export type StudentListQuery = z.infer<typeof studentListQuerySchema>;

export const reassignSectionSchema = z.object({
  studentIds: z.array(z.string().uuid()).min(1, "Select at least one student").max(500),
  sectionId: z.string().uuid("Choose a section"),
});
export type ReassignSectionInput = z.infer<typeof reassignSectionSchema>;
