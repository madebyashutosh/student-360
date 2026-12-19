import { z } from "zod";
import { paginationSchema, uuidSchema } from "@/lib/validation/common";
import { INTERVENTION_CATEGORIES, INTERVENTION_PRIORITIES, INTERVENTION_STATUSES, MEETING_TYPES } from "./shared";

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

/** `YYYY-MM-DD`, validated as a real calendar date, kept as UTC midnight for `@db.Date` columns. */
export const dateOnlySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((v) => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v), "Not a valid date")
  .transform((v) => new Date(`${v}T00:00:00.000Z`));

const NOTE = 4000;

// ---- assignments ----
export const assignMentorSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1).max(200),
  mentorId: z.string().min(1),
  reason: optionalText(500),
  /** Required to move a student who already has a different active mentor. */
  reassign: z.boolean().default(false),
});
export type AssignMentorInput = z.infer<typeof assignMentorSchema>;

export const endAssignmentSchema = z.object({
  studentIds: z.array(z.string().min(1)).min(1).max(200),
  reason: text(500),
});
export type EndAssignmentInput = z.infer<typeof endAssignmentSchema>;

export const assignmentListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  mentorId: z.string().min(1).optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  /** `active` (default) lists current assignments, `history` includes ended ones, `unassigned` lists students without a mentor. */
  view: z.enum(["active", "history", "unassigned"]).default("active"),
});
export type AssignmentListQuery = z.infer<typeof assignmentListSchema>;

// ---- sessions ----
export const sessionInputSchema = z.object({
  studentId: z.string().min(1),
  meetingDate: dateOnlySchema,
  meetingType: z.enum(MEETING_TYPES),
  summary: text(NOTE),
  academicObservations: optionalText(NOTE),
  generalObservations: optionalText(NOTE),
  supportNeeds: optionalText(NOTE),
  nextSteps: optionalText(NOTE),
  confidentialNotes: optionalText(NOTE),
  /** Creates a linked follow-up due on this date. */
  nextFollowUpDate: dateOnlySchema.optional(),
});
export type SessionInput = z.infer<typeof sessionInputSchema>;

/** Updates may correct content; the student and the follow-up schedule are managed elsewhere. */
export const sessionUpdateSchema = z
  .object({
    meetingDate: dateOnlySchema,
    meetingType: z.enum(MEETING_TYPES),
    summary: text(NOTE),
    academicObservations: z.string().trim().max(NOTE).nullable(),
    generalObservations: z.string().trim().max(NOTE).nullable(),
    supportNeeds: z.string().trim().max(NOTE).nullable(),
    nextSteps: z.string().trim().max(NOTE).nullable(),
    confidentialNotes: z.string().trim().max(NOTE).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type SessionUpdateInput = z.infer<typeof sessionUpdateSchema>;

export const sessionListSchema = paginationSchema.extend({
  studentId: z.string().min(1).optional(),
  mentorId: z.string().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  from: dateOnlySchema.optional(),
  to: dateOnlySchema.optional(),
});
export type SessionListQuery = z.infer<typeof sessionListSchema>;

// ---- interventions ----
export const interventionInputSchema = z.object({
  studentId: z.string().min(1),
  category: z.enum(INTERVENTION_CATEGORIES),
  reason: text(300),
  description: text(NOTE),
  actionPlan: optionalText(NOTE),
  responsibleId: z.string().min(1).optional(),
  priority: z.enum(INTERVENTION_PRIORITIES).default("MEDIUM"),
  expectedFollowUpOn: dateOnlySchema.optional(),
  confidentialNotes: optionalText(NOTE),
});
export type InterventionInput = z.infer<typeof interventionInputSchema>;

export const interventionUpdateSchema = z
  .object({
    category: z.enum(INTERVENTION_CATEGORIES),
    reason: text(300),
    description: text(NOTE),
    actionPlan: z.string().trim().max(NOTE).nullable(),
    responsibleId: z.string().min(1),
    priority: z.enum(INTERVENTION_PRIORITIES),
    confidentialNotes: z.string().trim().max(NOTE).nullable(),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type InterventionUpdateInput = z.infer<typeof interventionUpdateSchema>;

export const interventionStatusSchema = z.object({
  status: z.enum(INTERVENTION_STATUSES),
  note: optionalText(NOTE),
  /** Required when resolving or closing. */
  resolutionNotes: optionalText(NOTE),
  /** Schedules a follow-up; expected when the status is "Follow-up required". */
  nextFollowUpDate: dateOnlySchema.optional(),
});
export type InterventionStatusInput = z.infer<typeof interventionStatusSchema>;

export const interventionListSchema = paginationSchema.extend({
  studentId: z.string().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  status: z.enum(INTERVENTION_STATUSES).optional(),
  category: z.enum(INTERVENTION_CATEGORIES).optional(),
  priority: z.enum(INTERVENTION_PRIORITIES).optional(),
  /** `active` (default) hides resolved and closed interventions. */
  scope: z.enum(["active", "all"]).default("active"),
});
export type InterventionListQuery = z.infer<typeof interventionListSchema>;

// ---- follow-ups ----
export const followUpInputSchema = z
  .object({
    studentId: z.string().min(1),
    dueDate: dateOnlySchema,
    note: text(1000),
    sessionId: uuidSchema.optional(),
    interventionId: uuidSchema.optional(),
    assignedToId: z.string().min(1).optional(),
  })
  .refine((v) => !(v.sessionId && v.interventionId), "Link a follow-up to a session or an intervention, not both");
export type FollowUpInput = z.infer<typeof followUpInputSchema>;

export const followUpCompleteSchema = z.object({
  completionNotes: text(NOTE),
  /** Optionally schedule the next follow-up in the same step. */
  nextDueDate: dateOnlySchema.optional(),
  nextNote: optionalText(1000),
});
export type FollowUpCompleteInput = z.infer<typeof followUpCompleteSchema>;

export const followUpCancelSchema = z.object({ reason: text(500) });

export const followUpListSchema = paginationSchema.extend({
  studentId: z.string().min(1).optional(),
  q: z.string().trim().max(100).optional(),
  /** `open` = pending (default), `overdue`, `completed`, `all`. */
  view: z.enum(["open", "overdue", "completed", "all"]).default("open"),
});
export type FollowUpListQuery = z.infer<typeof followUpListSchema>;

// ---- my students & dashboard ----
export const myStudentsSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  semester: z.coerce.number().int().optional(),
  attention: z.enum(["all", "needs"]).default("all"),
  mentorId: z.string().min(1).optional(),
  sort: z.enum(["name", "institutionalId", "latest", "followUps", "interventions"]).default("name"),
  order: z.enum(["asc", "desc"]).default("asc"),
});
export type MyStudentsQuery = z.infer<typeof myStudentsSchema>;

export const dashboardFilterSchema = z.object({
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
});
export type DashboardFilter = z.infer<typeof dashboardFilterSchema>;
