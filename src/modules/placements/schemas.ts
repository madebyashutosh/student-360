import { z } from "zod";
import { paginationSchema, uuidSchema } from "@/lib/validation/common";
import { PLACEMENT_STATUSES, REVIEW_DECISIONS, VERIFICATION_STATUSES } from "./shared";

const text = (max: number) => z.string().trim().min(1, "Required").max(max);
export const MIN_YEAR = 2000;
const maxOfferYear = () => new Date().getUTCFullYear() + 1;

const year = (label: string) => z.coerce.number({ error: `${label} must be a year` }).int(`${label} must be a year`).min(MIN_YEAR, `${label} cannot be before ${MIN_YEAR}`);

const ctcSchema = z.coerce
  .number({ error: "Enter the package in lakhs per annum" })
  .positive("The package must be greater than zero")
  .max(9999, "The package looks too large; enter it in lakhs per annum")
  .transform((v) => Math.round(v * 100) / 100);

const fields = {
  companyName: text(150),
  designation: text(150),
  status: z.enum(PLACEMENT_STATUSES),
  offerYear: year("Offer year"),
  joiningYear: year("Joining year").nullable(),
  ctcLpa: ctcSchema.nullable(),
};

type YearRules = { offerYear?: number; joiningYear?: number | null; status?: (typeof PLACEMENT_STATUSES)[number] };

/** Cross-field rules, applied to whichever of the fields are present. The service re-applies them to the merged record on update. */
export function checkPlacementRules(v: YearRules, ctx: z.RefinementCtx): void {
  if (v.offerYear !== undefined && v.offerYear > maxOfferYear()) ctx.addIssue({ code: "custom", path: ["offerYear"], message: "The offer year cannot be in the future" });
  if (v.offerYear !== undefined && v.joiningYear != null && v.joiningYear < v.offerYear) ctx.addIssue({ code: "custom", path: ["joiningYear"], message: "The joining year cannot be before the offer year" });
  if (v.joiningYear != null && v.joiningYear > maxOfferYear() + 5) ctx.addIssue({ code: "custom", path: ["joiningYear"], message: "The joining year is too far ahead" });
  if (v.status === "JOINED" && v.joiningYear === null) ctx.addIssue({ code: "custom", path: ["joiningYear"], message: "Enter the joining year for a student who has joined" });
}

/** The year and status rules checked against a whole record (used after merging an update). */
export const placementRulesSchema = z.object({ status: z.enum(PLACEMENT_STATUSES), offerYear: z.number(), joiningYear: z.number().nullable() }).superRefine(checkPlacementRules);

/** The student is identified by internal id or by the unique institutional student ID. */
export const placementCreateSchema = z
  .object({
    studentId: z.string().min(1).optional(),
    institutionalId: z.string().trim().min(1).max(50).optional(),
    ...fields,
    joiningYear: fields.joiningYear.optional().default(null),
    ctcLpa: fields.ctcLpa.optional().default(null),
  })
  .superRefine((v, ctx) => {
    if (!v.studentId && !v.institutionalId) ctx.addIssue({ code: "custom", path: ["studentId"], message: "Select a student" });
    checkPlacementRules(v, ctx);
  });
export type PlacementCreateInput = z.infer<typeof placementCreateSchema>;

export const placementUpdateSchema = z
  .object(fields)
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update")
  .superRefine(checkPlacementRules);
export type PlacementUpdateInput = z.infer<typeof placementUpdateSchema>;

export const placementListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  studentId: z.string().min(1).optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  company: z.string().trim().max(150).optional(),
  offerYear: z.coerce.number().int().optional(),
  status: z.enum(PLACEMENT_STATUSES).optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
});
export type PlacementListQuery = z.infer<typeof placementListSchema>;

export const reviewSchema = z
  .object({ decision: z.enum(REVIEW_DECISIONS), remarks: z.string().trim().max(1000).optional() })
  .refine((v) => v.decision === "VERIFY" || (v.remarks && v.remarks.length >= 3), { path: ["remarks"], message: "Give a reason or specific feedback" });
export type ReviewInput = z.infer<typeof reviewSchema>;

export const overviewFilterSchema = z.object({
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  offerYear: z.coerce.number().int().optional(),
});
export type OverviewFilter = z.infer<typeof overviewFilterSchema>;
