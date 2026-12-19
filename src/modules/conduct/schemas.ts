import { z } from "zod";
import { dateOnlySchema, paginationSchema, uuidSchema } from "@/lib/validation/common";
import { ACTION_KINDS, CASE_STATUSES, DOCUMENT_KINDS, FINDINGS, NOTE_KINDS } from "./shared";

const text = (max: number, min = 1) => z.string().trim().min(min, min > 1 ? `Enter at least ${min} characters` : "Required").max(max);
const today = () => new Date(new Date().toISOString().slice(0, 10) + "T00:00:00.000Z");

const incidentDate = dateOnlySchema.refine((d) => d.getTime() <= Date.now() + 24 * 60 * 60 * 1000, "The incident date cannot be in the future");

const reportFields = {
  categoryId: uuidSchema,
  title: text(150),
  description: text(5000, 10),
  incidentDate,
};

/** The student is identified by internal id or by the unique institutional student ID. */
export const caseCreateSchema = z
  .object({ studentId: z.string().min(1).optional(), institutionalId: z.string().trim().min(1).max(50).optional(), ...reportFields })
  .superRefine((v, ctx) => {
    if (!v.studentId && !v.institutionalId) ctx.addIssue({ code: "custom", path: ["studentId"], message: "Select a student" });
  });
export type CaseCreateInput = z.infer<typeof caseCreateSchema>;

export const caseUpdateSchema = z.object(reportFields).partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type CaseUpdateInput = z.infer<typeof caseUpdateSchema>;

export const caseListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  studentId: z.string().min(1).optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  categoryId: uuidSchema.optional(),
  status: z.enum(CASE_STATUSES).optional(),
  year: z.coerce.number().int().min(1990).max(2200).optional(),
});
export type CaseListQuery = z.infer<typeof caseListSchema>;

export const overviewFilterSchema = z.object({
  departmentId: uuidSchema.optional(),
  year: z.coerce.number().int().min(1990).max(2200).optional(),
});
export type OverviewFilter = z.infer<typeof overviewFilterSchema>;

export const assignSchema = z.object({ reviewerId: z.string().min(1).nullable() });
export type AssignInput = z.infer<typeof assignSchema>;

export const noteSchema = z.object({ kind: z.enum(NOTE_KINDS).default("REVIEW"), body: text(4000) });
export type NoteInput = z.infer<typeof noteSchema>;

export const responseRequestSchema = z.object({
  sharedSummary: text(3000, 10),
  deadline: dateOnlySchema.refine((d) => d.getTime() >= today().getTime(), "The deadline cannot be in the past").nullable().optional().default(null),
  documentIds: z.array(uuidSchema).max(10).default([]),
});
export type ResponseRequestInput = z.infer<typeof responseRequestSchema>;

export const responseSchema = z.object({ body: text(5000, 10) });
export type ResponseInput = z.infer<typeof responseSchema>;

export const decisionSchema = z.object({
  finding: z.enum(FINDINGS),
  rationale: text(4000, 10),
  revisionReason: z.string().trim().max(1000).optional(),
});
export type DecisionInput = z.infer<typeof decisionSchema>;

export const actionSchema = z.object({
  kind: z.enum(ACTION_KINDS),
  description: text(3000, 5),
  effectiveDate: dateOnlySchema.nullable().optional().default(null),
});
export type ActionInput = z.infer<typeof actionSchema>;

export const communicateSchema = z.object({ message: text(3000, 5) });
export type CommunicateInput = z.infer<typeof communicateSchema>;

export const closeSchema = z.object({ remarks: z.string().trim().max(1000).optional() });
export type CloseInput = z.infer<typeof closeSchema>;

export const documentKindSchema = z.enum(DOCUMENT_KINDS).default("EVIDENCE");

const sortOrder = z.coerce.number().int().min(0).max(10_000);
export const categorySchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,39}$/, "Use 2–40 letters, digits or underscores, starting with a letter"),
  name: text(100),
  description: z
    .string()
    .trim()
    .max(500)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .default(null),
  isActive: z.boolean().default(true),
  sortOrder: sortOrder.default(0),
});
export type CategoryInput = z.infer<typeof categorySchema>;
export const categoryUpdateSchema = categorySchema.omit({ code: true }).partial().refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type CategoryUpdateInput = z.infer<typeof categoryUpdateSchema>;
