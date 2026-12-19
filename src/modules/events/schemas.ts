import { z } from "zod";
import { dateOnlySchema, paginationSchema, uuidSchema } from "@/lib/validation/common";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_LEVELS,
  DOCUMENT_KINDS,
  EVENT_CATEGORIES,
  EVENT_STATUSES,
  PARTICIPATION_MODES,
  PARTICIPATION_ROLES,
  REVIEW_DECISIONS,
  VERIFICATION_STATUSES,
  academicYearRange,
} from "./shared";

export { dateOnlySchema };

const text = (max: number) => z.string().trim().min(1).max(max);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const clearableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((v) => (v ? v : null));

const BODY = 4000;

const teamMembersBase = z
  .array(z.string().trim().min(1).max(100))
  .max(20)
  .transform((v) => [...new Set(v)]);
// Defaults belong on create only: on a partial update an absent list must stay absent, not be reset to empty.
const teamMembersSchema = teamMembersBase.default([]);

/** Only web links; anything else (javascript:, data:, file:) is rejected before it can be stored or rendered as a link. */
const linkSchema = z
  .string()
  .trim()
  .max(500)
  .refine((v) => {
    try {
      const u = new URL(v);
      return u.protocol === "https:" || u.protocol === "http:";
    } catch {
      return false;
    }
  }, "Enter a valid http(s) link");
const linksBase = z.array(linkSchema).max(5);
const linksSchema = linksBase.default([]);

const yearSchema = z.string().refine((v) => academicYearRange(v) !== null, "Use the format 2025-26");

// ---- events ----
const eventFields = {
  name: text(200),
  category: z.enum(EVENT_CATEGORIES),
  description: optionalText(BODY),
  organizer: text(200),
  startDate: dateOnlySchema,
  endDate: dateOnlySchema,
  venue: optionalText(200),
  participationMode: z.enum(PARTICIPATION_MODES).default("INDIVIDUAL_OR_TEAM"),
};

export const eventInputSchema = z.object(eventFields).refine((v) => v.endDate >= v.startDate, { path: ["endDate"], message: "The end date cannot be before the start date" });
export type EventInput = z.infer<typeof eventInputSchema>;

export const eventUpdateSchema = z
  .object({
    name: text(200),
    category: z.enum(EVENT_CATEGORIES),
    description: clearableText(BODY),
    organizer: text(200),
    startDate: dateOnlySchema,
    endDate: dateOnlySchema,
    venue: clearableText(200),
    participationMode: z.enum(PARTICIPATION_MODES),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update")
  .refine((v) => !v.startDate || !v.endDate || v.endDate >= v.startDate, { path: ["endDate"], message: "The end date cannot be before the start date" });
export type EventUpdateInput = z.infer<typeof eventUpdateSchema>;

export const eventCancelSchema = z.object({ reason: text(500) });

export const eventListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  category: z.enum(EVENT_CATEGORIES).optional(),
  status: z.enum(EVENT_STATUSES).optional(),
  academicYear: yearSchema.optional(),
});
export type EventListQuery = z.infer<typeof eventListSchema>;

// ---- participation ----
export const addParticipantsSchema = z.object({
  eventId: uuidSchema,
  studentIds: z.array(z.string().min(1)).min(1).max(200),
  role: z.enum(PARTICIPATION_ROLES),
  /** Defaults to the event's start date. */
  participationDate: dateOnlySchema.optional(),
  teamName: optionalText(150),
  teamMembers: teamMembersSchema,
  result: optionalText(300),
  position: optionalText(100),
});
export type AddParticipantsInput = z.infer<typeof addParticipantsSchema>;

export const participationUpdateSchema = z
  .object({
    role: z.enum(PARTICIPATION_ROLES),
    participationDate: dateOnlySchema,
    teamName: clearableText(150),
    teamMembers: teamMembersBase,
    result: clearableText(300),
    position: clearableText(100),
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");
export type ParticipationUpdateInput = z.infer<typeof participationUpdateSchema>;

export const participationListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  eventId: uuidSchema.optional(),
  studentId: z.string().min(1).optional(),
  role: z.enum(PARTICIPATION_ROLES).optional(),
  eventCategory: z.enum(EVENT_CATEGORIES).optional(),
  academicYear: yearSchema.optional(),
});
export type ParticipationListQuery = z.infer<typeof participationListSchema>;

// ---- achievements ----
const achievementFields = {
  title: text(200),
  category: z.enum(ACHIEVEMENT_CATEGORIES),
  description: optionalText(BODY),
  eventId: uuidSchema.optional(),
  eventName: optionalText(200),
  organizer: optionalText(200),
  achievementDate: dateOnlySchema,
  level: z.enum(ACHIEVEMENT_LEVELS),
  position: optionalText(150),
  isTeam: z.boolean().default(false),
  teamMembers: teamMembersSchema,
  links: linksSchema,
};

const notInFuture = (v: { achievementDate: Date }) => v.achievementDate.getTime() <= Date.now() + 86_400_000;
const FUTURE = { path: ["achievementDate"], message: "The achievement date cannot be in the future" };
const individualOnly = (v: { isTeam: boolean; teamMembers: string[] }) => v.isTeam || v.teamMembers.length === 0;
const TEAM = { path: ["teamMembers"], message: "Team members apply only to team achievements" };

/** A student's own submission. */
export const achievementSubmitSchema = z.object(achievementFields).refine(notInFuture, FUTURE).refine(individualOnly, TEAM);
export type AchievementSubmitInput = z.infer<typeof achievementSubmitSchema>;

/** A staff-created record for a student. */
export const achievementCreateSchema = z
  .object({ ...achievementFields, studentId: z.string().min(1), awardDetails: optionalText(1000) })
  .refine(notInFuture, FUTURE)
  .refine(individualOnly, TEAM);
export type AchievementCreateInput = z.infer<typeof achievementCreateSchema>;

export const achievementUpdateSchema = z
  .object({
    title: text(200),
    category: z.enum(ACHIEVEMENT_CATEGORIES),
    description: clearableText(BODY),
    eventId: uuidSchema.nullable(),
    eventName: clearableText(200),
    organizer: clearableText(200),
    achievementDate: dateOnlySchema,
    level: z.enum(ACHIEVEMENT_LEVELS),
    position: clearableText(150),
    awardDetails: clearableText(1000),
    isTeam: z.boolean(),
    teamMembers: teamMembersBase,
    links: linksBase,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update")
  .refine((v) => !v.achievementDate || notInFuture({ achievementDate: v.achievementDate }), FUTURE);
export type AchievementUpdateInput = z.infer<typeof achievementUpdateSchema>;

export const achievementListSchema = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  studentId: z.string().min(1).optional(),
  category: z.enum(ACHIEVEMENT_CATEGORIES).optional(),
  level: z.enum(ACHIEVEMENT_LEVELS).optional(),
  status: z.enum(VERIFICATION_STATUSES).optional(),
  source: z.enum(["STUDENT", "STAFF"]).optional(),
  eventCategory: z.enum(EVENT_CATEGORIES).optional(),
  academicYear: yearSchema.optional(),
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
});
export type AchievementListQuery = z.infer<typeof achievementListSchema>;

/** `open` is the work still to do; `decided` is the record of earlier decisions. */
export const queueQuerySchema = achievementListSchema.extend({ view: z.enum(["open", "decided"]).default("open") });
export type QueueQuery = z.infer<typeof queueQuerySchema>;

export const reviewSchema = z
  .object({ decision: z.enum(REVIEW_DECISIONS), remarks: z.string().trim().max(1000).optional() })
  .refine((v) => (v.decision !== "REJECT" && v.decision !== "REQUEST_CORRECTION") || (v.remarks && v.remarks.length >= 3), {
    path: ["remarks"],
    message: "Give a reason or specific feedback",
  });
export type ReviewInput = z.infer<typeof reviewSchema>;

// ---- dashboard and profile ----
export const dashboardFilterSchema = z.object({
  departmentId: uuidSchema.optional(),
  admissionYear: z.coerce.number().int().optional(),
  academicYear: yearSchema.optional(),
});
export type DashboardFilter = z.infer<typeof dashboardFilterSchema>;

export const studentEventsFilterSchema = z.object({
  academicYear: yearSchema.optional(),
  category: z.enum(ACHIEVEMENT_CATEGORIES).optional(),
  eventCategory: z.enum(EVENT_CATEGORIES).optional(),
  level: z.enum(ACHIEVEMENT_LEVELS).optional(),
  status: z.enum(VERIFICATION_STATUSES).optional(),
});
export type StudentEventsFilter = z.infer<typeof studentEventsFilterSchema>;

export const documentKindSchema = z.enum(DOCUMENT_KINDS);
