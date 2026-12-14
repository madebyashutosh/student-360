import { z } from "zod";
import { semesterNumber } from "@/modules/institution";
import { IMPORT_FIELDS } from "./shared";

const uuid = z.uuid("Invalid selection");
const semester = semesterNumber;
const code = z
  .string()
  .trim()
  .min(1, "Required")
  .max(30)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Use letters, numbers and . _ / - only")
  .transform((v) => v.toUpperCase());
const name = z.string().trim().min(2, "Enter a name").max(120);
const academicYear = z.string().trim().regex(/^\d{4}-\d{2,4}$/, "Use a format like 2025-26");

export const subjectSchema = z.object({
  departmentId: uuid,
  code,
  name,
  credits: z.coerce.number().min(0.5, "Credits must be at least 0.5").max(30).multipleOf(0.5, "Use steps of 0.5"),
  semester,
  isActive: z.boolean().default(true),
});
export const updateSubjectSchema = subjectSchema.omit({ departmentId: true });

export const allocateSubjectsSchema = z
  .object({
    subjectIds: z.array(uuid).min(1, "Select at least one subject").max(50),
    semester,
    academicYear,
    /** Either explicit students or a student filter. */
    studentIds: z.array(z.string().min(1)).max(500).optional(),
    departmentId: uuid.optional(),
    /** Student filter: a program and its admission year, optionally narrowed to one section of that program and admission year. */
    programId: uuid.optional(),
    admissionYear: z.coerce.number().int().min(1950).max(2200).optional(),
    sectionId: uuid.optional(),
  })
  .refine((v) => (v.studentIds?.length ?? 0) > 0 || (v.departmentId && v.programId && v.admissionYear), {
    message: "Choose students, or a department, program and admission year",
  });

export const deallocateSchema = z.object({ allocationId: uuid });

export const examinationSchema = z.object({
  name: z.string().trim().min(2).max(80),
  academicYear,
  semester,
  departmentId: uuid,
  programId: uuid,
  admissionYear: z.coerce.number().int().min(1950, "Enter a valid year").max(2200, "Enter a valid year"),
  gradingSchemeId: uuid.optional(),
  defaultMaxMarks: z.coerce.number().positive().max(10000).default(100),
});

const bandSchema = z.object({
  grade: z.string().trim().min(1).max(8),
  minPercent: z.coerce.number().min(0).max(100),
  gradePoints: z.coerce.number().min(0).max(100),
  isPass: z.boolean(),
});

export const gradingSchemeSchema = z.object({
  code,
  name,
  maxGradePoint: z.coerce.number().positive().max(100),
  cgpaAttemptPolicy: z.enum(["LATEST", "BEST"]),
  cgpaIncludesFailed: z.boolean(),
  goodStandingMinCgpa: z.coerce.number().min(0).max(100),
  isDefault: z.boolean().default(false),
  bands: z.array(bandSchema).min(1).max(30),
});

export const publishSchema = z.object({ importId: uuid.optional() });
export const unpublishSchema = z.object({ reason: z.string().trim().min(5, "Give a reason (at least 5 characters)").max(500) });

export const editResultSchema = z.object({
  marksObtained: z.coerce.number().min(0),
  maxMarks: z.coerce.number().positive().optional(),
  grade: z.string().trim().min(1).max(8).optional(),
});

const mappingField = z.string().trim().min(1).max(200).optional();
export const importMappingSchema = z.object(
  Object.fromEntries(IMPORT_FIELDS.map((f) => [f.key, mappingField])) as Record<(typeof IMPORT_FIELDS)[number]["key"], typeof mappingField>,
);

export const importValidateSchema = z.object({
  mapping: importMappingSchema,
  replaceDrafts: z.boolean().default(false),
});
export const importCommitSchema = z.object({
  mapping: importMappingSchema,
  /** Replace existing unpublished (draft) results for the same student, subject and examination. */
  replaceDrafts: z.boolean().default(false),
});

export const academicFilterSchema = z.object({
  school: z.string().optional(),
  dept: z.string().optional(),
  program: z.string().optional(),
  year: z.coerce.number().int().optional().catch(undefined),
  section: z.string().optional(),
  semester: semesterNumber.optional().catch(undefined),
});

export type SubjectInput = z.infer<typeof subjectSchema>;
export type UpdateSubjectInput = z.infer<typeof updateSubjectSchema>;
export type AllocateSubjectsInput = z.infer<typeof allocateSubjectsSchema>;
export type ExaminationInput = z.infer<typeof examinationSchema>;
export type GradingSchemeInput = z.infer<typeof gradingSchemeSchema>;
export type EditResultInput = z.infer<typeof editResultSchema>;
