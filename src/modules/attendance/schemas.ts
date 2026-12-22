import { z } from "zod";
import { ATTENDANCE_STATUSES, ELIGIBILITY_STATUSES, MAX_SLOT, THRESHOLD_LEVELS } from "./shared";

const academicYear = z.string().trim().regex(/^\d{4}-\d{2,4}$/, "Use a format like 2025-26");
const uuid = (label: string) => z.string().uuid(`Select a ${label}`);
const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD").refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Enter a real calendar date");
const slot = z.coerce.number().int("Session number must be a whole number").min(1).max(MAX_SLOT);

export const sessionInputSchema = z.object({
  subjectId: uuid("subject"),
  sectionId: uuid("section"),
  semester: z.coerce.number().int().min(1).max(20),
  academicYear,
  date: dateOnly,
  slot: slot.default(1),
  topic: z.string().trim().max(200).optional(),
});
export type SessionInput = z.infer<typeof sessionInputSchema>;

export const sessionListSchema = z.object({
  subjectId: z.string().uuid().optional(),
  sectionId: z.string().uuid().optional(),
  semester: z.coerce.number().int().min(1).max(20).optional(),
  academicYear: academicYear.optional(),
  status: z.enum(["OPEN", "SUBMITTED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type SessionListQuery = z.infer<typeof sessionListSchema>;

export const markSchema = z.object({
  marks: z
    .array(z.object({ studentId: z.string().min(1), status: z.enum(ATTENDANCE_STATUSES) }))
    .min(1, "Mark at least one student")
    .max(1000),
});
export type MarkInput = z.infer<typeof markSchema>;

export const correctionSchema = z.object({
  studentId: z.string().min(1),
  status: z.enum(ATTENDANCE_STATUSES),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(500),
});
export type CorrectionInput = z.infer<typeof correctionSchema>;

export const lectureCorrectionSchema = z.object({
  changes: z.array(z.object({ studentId: z.string().min(1), status: z.enum(ATTENDANCE_STATUSES) })).min(1, "Change at least one student").max(1000),
  reason: z.string().trim().min(5, "Give a reason of at least 5 characters").max(500),
});
export type LectureCorrectionInput = z.infer<typeof lectureCorrectionSchema>;

export const thresholdSchema = z
  .object({
    level: z.enum(THRESHOLD_LEVELS),
    departmentId: z.string().uuid().optional(),
    programId: z.string().uuid().optional(),
    admissionYear: z.coerce.number().int().min(1990).max(2100).optional(),
    subjectId: z.string().uuid().optional(),
    minPercent: z.coerce.number().min(0, "Enter a value from 0 to 100").max(100, "Enter a value from 0 to 100").refine((v) => Math.round(v * 100) / 100 === v, "Use at most two decimals"),
    note: z.string().trim().max(300).optional(),
  })
  .superRefine((v, ctx) => {
    const need = { INSTITUTION: [], DEPARTMENT: ["departmentId"], PROGRAM: ["programId"], SUBJECT: ["subjectId"] }[v.level] as ("departmentId" | "programId" | "subjectId")[];
    for (const key of need) if (!v[key]) ctx.addIssue({ code: "custom", path: [key], message: `Select the ${key.replace("Id", "")} this threshold applies to` });
    for (const key of ["departmentId", "programId", "subjectId"] as const) {
      if (!need.includes(key) && v[key]) ctx.addIssue({ code: "custom", path: [key], message: "Not used for this threshold level" });
    }
    if (v.level !== "PROGRAM" && v.admissionYear) ctx.addIssue({ code: "custom", path: ["admissionYear"], message: "Not used for this threshold level" });
  });
export type ThresholdInput = z.infer<typeof thresholdSchema>;

export const assignmentSchema = z.object({
  facultyId: z.string().min(1, "Select a faculty member"),
  subjectId: uuid("subject"),
  sectionId: uuid("section"),
  academicYear,
});
export type AssignmentInput = z.infer<typeof assignmentSchema>;

export const attendanceFilterSchema = z.object({
  dept: z.string().uuid().optional().catch(undefined),
  program: z.string().uuid().optional().catch(undefined),
  year: z.coerce.number().int().min(1990).max(2100).optional().catch(undefined),
  section: z.string().uuid().optional().catch(undefined),
  semester: z.coerce.number().int().min(1).max(20).optional().catch(undefined),
  subject: z.string().uuid().optional().catch(undefined),
  academicYear: academicYear.optional().catch(undefined),
  status: z.enum(ELIGIBILITY_STATUSES).optional().catch(undefined),
});

export const reportQuerySchema = attendanceFilterSchema.extend({
  groupBy: z.enum(["section", "program", "semester", "subject"]).default("section"),
  format: z.enum(["json", "csv"]).default("json"),
});
export type ReportQuery = z.infer<typeof reportQuerySchema>;

export const importContextSchema = z.object({
  academicYear,
  semester: z.coerce.number().int().min(1).max(20),
  sectionId: uuid("section"),
});
export type ImportContext = z.infer<typeof importContextSchema>;

export const analyticsQuerySchema = z.object({
  from: dateOnly.optional(),
  to: dateOnly.optional(),
  section: z.string().uuid().optional(),
  subject: z.string().uuid().optional(),
  batch: z.coerce.number().int().min(1990).max(2100).optional(),
  /** Narrows the student table to students with at least one record of this status. */
  status: z.enum(ATTENDANCE_STATUSES).optional(),
  /** Overrides the institutional minimum for the "below threshold" list. */
  threshold: z.coerce.number().min(1).max(100).optional(),
});
export type AnalyticsQuery = z.infer<typeof analyticsQuerySchema>;
