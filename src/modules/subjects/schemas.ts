import { z } from "zod";
import { semesterNumber } from "@/modules/institution";
import { paginationSchema } from "@/lib/validation/common";
import { SUBJECT_CATEGORIES } from "./shared";

const uuid = z.uuid("Invalid selection");
const academicYear = z.string().trim().regex(/^\d{4}-\d{2,4}$/, "Use a format like 2025-26");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const emptyToUndefined = (v: unknown) => (v === "" || v === null ? undefined : v);

export const MAX_TOPICS = 300;

const code = z
  .string()
  .trim()
  .min(1, "Required")
  .max(30)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._/-]*$/, "Use letters, numbers and . _ / - only")
  .transform((v) => v.toUpperCase());

export const createSubjectSchema = z.object({
  departmentId: uuid,
  code,
  name: z.string().trim().min(2, "Enter a name").max(120),
  description: optionalText(1000),
  category: z.enum(SUBJECT_CATEGORIES).default("THEORY"),
  credits: z.coerce.number().min(0.5, "Credits must be at least 0.5").max(30).multipleOf(0.5, "Use steps of 0.5"),
  /** Typical semester; where the subject is actually taught is set by its offerings. */
  semester: semesterNumber,
  prerequisiteIds: z.array(uuid).max(20).default([]),
  /** Also create the first offering (home department, typical semester). */
  createOffering: z.boolean().default(true),
});
export type CreateSubjectInput = z.infer<typeof createSubjectSchema>;

export const updateSubjectDetailsSchema = createSubjectSchema.omit({ departmentId: true, createOffering: true });
export type UpdateSubjectDetailsInput = z.infer<typeof updateSubjectDetailsSchema>;

export const subjectListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["active", "archived", "all"]).default("active"),
  departmentId: z.preprocess(emptyToUndefined, uuid.optional()),
  category: z.preprocess(emptyToUndefined, z.enum(SUBJECT_CATEGORIES).optional()),
  sort: z.enum(["code", "name", "credits", "updated"]).default("code"),
  order: z.enum(["asc", "desc"]).default("asc"),
});
export type SubjectListQuery = z.infer<typeof subjectListQuerySchema>;

export const offeringSchema = z.object({
  departmentId: uuid,
  programId: z.preprocess(emptyToUndefined, uuid.optional()),
  admissionYear: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1990).max(2100).optional()),
  sectionId: z.preprocess(emptyToUndefined, uuid.optional()),
  semester: semesterNumber,
  academicYear: z.preprocess(emptyToUndefined, academicYear.optional()),
});
export type OfferingInput = z.infer<typeof offeringSchema>;

export const offeringListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  subjectId: z.preprocess(emptyToUndefined, uuid.optional()),
  departmentId: z.preprocess(emptyToUndefined, uuid.optional()),
  programId: z.preprocess(emptyToUndefined, uuid.optional()),
  admissionYear: z.preprocess(emptyToUndefined, z.coerce.number().int().min(1990).max(2100).optional()),
  sectionId: z.preprocess(emptyToUndefined, uuid.optional()),
  semester: z.preprocess(emptyToUndefined, semesterNumber.optional()),
  academicYear: z.preprocess(emptyToUndefined, academicYear.optional()),
  status: z.enum(["active", "archived", "all"]).default("active"),
});
export type OfferingListQuery = z.infer<typeof offeringListQuerySchema>;

export const topicSchema = z.object({
  type: z.enum(["THEORY", "PRACTICAL"]),
  topic: z.string().trim().min(2, "Enter a topic").max(200),
  durationMinutes: z.preprocess(emptyToUndefined, z.coerce.number().int().min(15).max(240).optional()),
});
export type TopicInput = z.infer<typeof topicSchema>;

export const versionContentSchema = z.object({
  title: z.string().trim().min(2, "Enter a title").max(120),
  effectiveAcademicYear: z.preprocess(emptyToUndefined, academicYear.optional()),
  changeSummary: optionalText(500),
  topics: z.array(topicSchema).max(MAX_TOPICS).default([]),
});
export type VersionContentInput = z.infer<typeof versionContentSchema>;

/** Starts a draft: from scratch, or as a revision (copy) of an existing version. */
// Topics must stay undefined when omitted so a revision copies the base version's topics.
export const createVersionSchema = versionContentSchema.omit({ topics: true }).partial({ title: true }).extend({
  topics: z.array(topicSchema).max(MAX_TOPICS).optional(),
  basedOnVersionId: z.preprocess(emptyToUndefined, uuid.optional()),
});
export type CreateVersionInput = z.infer<typeof createVersionSchema>;

export const publishVersionSchema = z.object({
  changeSummary: z.string().trim().min(3, "Describe what changed").max(500),
});
export type PublishVersionInput = z.infer<typeof publishVersionSchema>;

export const planListQuerySchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.preprocess(emptyToUndefined, z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).optional()),
  departmentId: z.preprocess(emptyToUndefined, uuid.optional()),
});
export type PlanListQuery = z.infer<typeof planListQuerySchema>;
