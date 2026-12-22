import { z } from "zod";
import { semesterNumber } from "@/modules/institution";
import { MAX_EXPECTED_SESSIONS, MAX_LECTURES } from "@/modules/subjects";
import { timeToMinutes } from "./engine";
import { CALENDAR_STATUSES, CANCEL_RESOLUTIONS, DAY_OFF_KINDS, HOLIDAY_KINDS, LECTURE_TYPES, MAX_PLAN_SESSIONS, ROOM_KINDS, SLOT_KINDS, SLOT_PATTERNS, WEEKLY_MODES } from "./shared";

const uuid = z.string().uuid("Invalid selection");
const academicYear = z.string().trim().regex(/^\d{4}-\d{2,4}$/, "Use a format like 2025-26");
const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .refine((v) => new Date(`${v}T00:00:00Z`).toISOString().startsWith(v), "Enter a real calendar date");
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use the format HH:mm");
const reason = (label: string) => z.string().trim().min(3, `${label} is required`).max(500);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const optionalUuid = z.union([uuid, z.null()]).optional();

// Rooms ---------------------------------------------------------------------------------------

export const roomSchema = z.object({
  code: z.string().trim().min(1, "Enter a code").max(30).transform((v) => v.toUpperCase()),
  name: z.string().trim().min(2, "Enter a name").max(100),
  kind: z.enum(ROOM_KINDS),
  departmentId: optionalUuid,
  isActive: z.boolean().default(true),
});
export type RoomInput = z.infer<typeof roomSchema>;

// Calendar ------------------------------------------------------------------------------------

export const calendarSchema = z
  .object({
    departmentId: uuid,
    academicYear,
    semester: semesterNumber,
    startDate: dateOnly,
    endDate: dateOnly,
    workingDays: z.array(z.number().int().min(0).max(6)).min(1, "Select at least one working day").max(7),
    lectureMinutes: z.coerce.number().int().min(15, "At least 15 minutes").max(240),
    slots: z
      .array(
        z.object({
          number: z.number().int().min(1).max(20),
          label: optionalText(40),
          kind: z.enum(SLOT_KINDS).default("LECTURE"),
          start: clock,
          end: clock,
        }),
      )
      .max(20),
    weekly: z
      .array(z.object({ weekday: z.number().int().min(0).max(6), slotNumber: z.number().int().min(1).max(20), pattern: z.enum(SLOT_PATTERNS) }))
      .max(140),
    holidays: z
      .array(
        z.object({
          name: z.string().trim().min(2, "Enter a name").max(100),
          kind: z.enum(HOLIDAY_KINDS).default("HOLIDAY"),
          startDate: dateOnly,
          endDate: dateOnly,
          /** Special working days only: the weekday whose weekly pattern the date follows. */
          followsWeekday: z.number().int().min(0).max(6).nullable().optional(),
        }),
      )
      .max(200),
    /** Sections put on this calendar; they inherit the default dates. Existing overrides are never touched. */
    sectionIds: z.array(uuid).max(200).default([]),
    /** Proceed even though scheduled lectures of inheriting sections fall outside the new default dates. */
    acknowledgeImpact: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    if (value.endDate < value.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must not be before the start date" });
    const numbers = value.slots.map((s) => s.number);
    if (new Set(numbers).size !== numbers.length) ctx.addIssue({ code: "custom", path: ["slots"], message: "Slot numbers must be unique" });
    const ordered = [...value.slots].sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start));
    ordered.forEach((slot, i) => {
      if (timeToMinutes(slot.end) <= timeToMinutes(slot.start)) ctx.addIssue({ code: "custom", path: ["slots"], message: `Slot ${slot.number} must end after it starts` });
      if (i > 0 && timeToMinutes(slot.start) < timeToMinutes(ordered[i - 1].end)) {
        ctx.addIssue({ code: "custom", path: ["slots"], message: `Slots ${ordered[i - 1].number} and ${slot.number} overlap` });
      }
    });
    const lecture = new Set(value.slots.filter((s) => s.kind === "LECTURE").map((s) => s.number));
    const cells = new Set<string>();
    for (const cell of value.weekly) {
      if (!lecture.has(cell.slotNumber)) ctx.addIssue({ code: "custom", path: ["weekly"], message: `Slot ${cell.slotNumber} is not a lecture slot` });
      if (!value.workingDays.includes(cell.weekday)) ctx.addIssue({ code: "custom", path: ["weekly"], message: "Weekly slots are set for a day that is not a working day" });
      const key = `${cell.weekday}|${cell.slotNumber}`;
      if (cells.has(key)) ctx.addIssue({ code: "custom", path: ["weekly"], message: "Duplicate weekly slot" });
      cells.add(key);
    }
    const daysOff = value.holidays.filter((h) => (DAY_OFF_KINDS as readonly string[]).includes(h.kind));
    for (const h of value.holidays) {
      if (h.endDate < h.startDate) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: end date is before the start date` });
      if (h.kind !== "SPECIAL_WORKING") continue;
      if (h.startDate !== h.endDate) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: a special working day is a single date` });
      if (h.followsWeekday === null || h.followsWeekday === undefined) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: choose the weekday it follows` });
      else if (!value.workingDays.includes(h.followsWeekday)) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: it must follow a working day of the week` });
      if (h.startDate < value.startDate || h.startDate > value.endDate) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: the date is outside the semester` });
      const clash = daysOff.find((off) => off.startDate <= h.startDate && h.startDate <= off.endDate);
      if (clash) ctx.addIssue({ code: "custom", path: ["holidays"], message: `${h.name}: the date falls within "${clash.name}", which is a day off` });
    }
  });
export type CalendarInputValues = z.infer<typeof calendarSchema>;

export const weeklyCellSchema = z.object({ weekday: z.number().int().min(0).max(6), slotNumber: z.number().int().min(1).max(20), pattern: z.enum(SLOT_PATTERNS) });

/** A section's own weekly pattern. INHERIT removes it so the section follows the calendar again. */
export const sectionWeeklySchema = z.object({
  mode: z.enum(WEEKLY_MODES),
  cells: z.array(weeklyCellSchema).max(140).default([]),
  acknowledgeImpact: z.boolean().default(false),
});
export type SectionWeeklyInput = z.infer<typeof sectionWeeklySchema>;
export type WeeklyCellInput = z.infer<typeof weeklyCellSchema>;

/** A period when a faculty member cannot teach: a date range, optionally one weekday and a time window. */
export const facultyUnavailabilitySchema = z
  .object({
    facultyId: z.string().min(1, "Select the faculty"),
    startDate: dateOnly,
    endDate: dateOnly,
    weekday: z.number().int().min(0).max(6).nullable().optional(),
    start: clock.nullable().optional(),
    end: clock.nullable().optional(),
    reason: reason("A reason"),
  })
  .superRefine((v, ctx) => {
    if (v.endDate < v.startDate) ctx.addIssue({ code: "custom", path: ["endDate"], message: "End date must not be before the start date" });
    else if ((Date.parse(`${v.endDate}T00:00:00Z`) - Date.parse(`${v.startDate}T00:00:00Z`)) / 86_400_000 > 366) ctx.addIssue({ code: "custom", path: ["endDate"], message: "A period cannot be longer than a year" });
    if (!!v.start !== !!v.end) ctx.addIssue({ code: "custom", path: ["end"], message: "Give both a start and an end time, or neither for the whole day" });
    else if (v.start && v.end && timeToMinutes(v.end) <= timeToMinutes(v.start)) ctx.addIssue({ code: "custom", path: ["end"], message: "The end time must be after the start time" });
  });
export type FacultyUnavailabilityInput = z.infer<typeof facultyUnavailabilitySchema>;

export const calendarStatusSchema = z.object({ status: z.enum(CALENDAR_STATUSES) });

/** Corrected cells of an import preview. The server re-validates them; nothing sent here is trusted as parsed data. */
export const importValidateSchema = z.object({ cells: z.array(weeklyCellSchema).max(140) });
export const importCommitSchema = z.object({ cells: z.array(weeklyCellSchema).max(140).optional(), acknowledgeImpact: z.boolean().default(false) });
export const importPreviewContextSchema = z.object({ sectionId: uuid.optional() });

/** Same dates for every listed section; a null date inherits the calendar default, so both null resets. */
export const sectionDatesSchema = z.object({
  sectionIds: z.array(uuid).min(1, "Select at least one section").max(200),
  startDate: dateOnly.nullable().default(null),
  endDate: dateOnly.nullable().default(null),
  acknowledgeImpact: z.boolean().default(false),
});
export type SectionDatesInput = z.infer<typeof sectionDatesSchema>;

// Plans ---------------------------------------------------------------------------------------

export const plannedSessionSchema = z.object({
  type: z.enum(LECTURE_TYPES),
  topic: z.string().trim().min(2, "Enter a topic").max(200),
  durationMinutes: z.coerce.number().int().min(15).max(240).optional(),
});
export type PlannedSessionInput = z.infer<typeof plannedSessionSchema>;

export const planSchema = z.object({
  subjectId: uuid,
  sectionId: uuid,
  academicYear,
  semester: semesterNumber,
  facultyId: z.string().min(1, "Select the faculty"),
  theoryRoomId: optionalUuid,
  practicalRoomId: optionalUuid,
  /** Start from a published lecture plan version of the subject; its topics seed the sessions. */
  versionId: optionalUuid,
  sessions: z.array(plannedSessionSchema).max(MAX_PLAN_SESSIONS).default([]),
});
export type PlanInputValues = z.infer<typeof planSchema>;

export const PLAN_PROPAGATIONS = ["NONE", "FUTURE_UNCHANGED"] as const;
export type PlanPropagation = (typeof PLAN_PROPAGATIONS)[number];

export const updatePlanSchema = z.object({
  facultyId: z.string().min(1, "Select the faculty"),
  theoryRoomId: optionalUuid,
  practicalRoomId: optionalUuid,
  /** Whether a new plan faculty also takes over the future scheduled lectures that still follow the plan. */
  propagate: z.enum(PLAN_PROPAGATIONS).default("NONE"),
  /** Required to propagate when the preview shows lectures that would change. */
  acknowledgeImpact: z.boolean().default(false),
});
export type UpdatePlanInput = z.infer<typeof updatePlanSchema>;

export const addPlannedSessionsSchema = z.object({
  sessions: z.array(plannedSessionSchema).min(1).max(MAX_PLAN_SESSIONS),
  /** 1-based position to insert at; appended when omitted. */
  position: z.coerce.number().int().min(1).optional(),
});

export const reorderSchema = z.object({ order: z.array(uuid).min(1).max(MAX_PLAN_SESSIONS) });

// Timetable -----------------------------------------------------------------------------------

export const generateSchema = z.object({
  calendarId: uuid,
  planIds: z.array(uuid).max(500).optional(),
  fromDate: dateOnly.optional(),
  /** Generate only for these sections. Omitted: the whole department calendar, as before. */
  sectionIds: z.array(uuid).min(1).max(200).optional(),
  /** Rank feasible slots by the default scheduling preferences (one subject per day, gaps, weekly balance). Off by default. */
  softPreferences: z.boolean().optional(),
});

/** NEW_ONLY schedules only the sessions that still have no lecture. A later REVISE mode may also move future lectures. */
export const REVISION_MODES = ["NEW_ONLY"] as const;
export const revisionSchema = z.object({ mode: z.enum(REVISION_MODES).default("NEW_ONLY"), fromDate: dateOnly.optional(), softPreferences: z.boolean().optional() });
export const draftMoveSchema = z.object({ date: dateOnly, slotId: uuid, roomId: optionalUuid });
export const draftRemoveSchema = z.object({ reason: reason("A reason for removing the session from the draft") });
export const publishSchema = z.object({
  /** Required when sessions stay unscheduled (including ones removed from the draft). */
  acknowledgeUnscheduled: z.boolean().default(false),
});
export const readinessSchema = z.object({ calendarId: uuid, sectionIds: z.array(uuid).max(200).optional(), fromDate: dateOnly.optional(), softPreferences: z.boolean().optional() });

// Schedule changes ----------------------------------------------------------------------------

export const rescheduleSchema = z.object({
  date: dateOnly,
  slotId: uuid,
  roomId: optionalUuid,
  reason: reason("A reason"),
});

export const cancelSchema = z.object({
  reason: reason("A cancellation reason"),
  resolution: z.enum(CANCEL_RESOLUTIONS).default("LEAVE"),
});
export const cancelPreviewSchema = z.object({ resolution: z.enum(CANCEL_RESOLUTIONS) });

export const extraClassSchema = z.object({
  subjectId: uuid,
  sectionId: uuid,
  academicYear,
  type: z.enum(LECTURE_TYPES),
  topic: z.string().trim().min(2, "Enter the topic or purpose").max(200),
  facultyId: z.string().min(1, "Select the faculty"),
  date: dateOnly,
  slotId: uuid,
  roomId: optionalUuid,
  reason: reason("A reason for the extra class"),
});
export type ExtraClassInput = z.infer<typeof extraClassSchema>;

const placementFields = { date: dateOnly, slotId: uuid, facultyId: z.string().min(1, "Select the faculty"), roomId: optionalUuid };

/**
 * Places a required class on the timetable: either a planned session that has no lecture yet, or a new lecture that is first
 * added to the plan's demand. A structured plan names the topic (existing or new) and the subtopic the lecture covers.
 */
export const requiredClassSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("EXISTING"), plannedSessionId: uuid, reason: reason("A reason").optional(), ...placementFields }),
  z.object({
    mode: z.literal("NEW"),
    planId: uuid,
    type: z.enum(LECTURE_TYPES),
    topic: z.string().trim().min(2, "Enter a topic").max(200).optional(),
    durationMinutes: z.coerce.number().int().min(15).max(240).optional(),
    structure: z
      .object({
        topicId: uuid.optional(),
        newTopic: z.object({ name: z.string().trim().min(1, "Enter the topic name").max(200), moduleTitle: z.string().trim().min(1).max(200).optional() }).optional(),
        subtopic: z.object({
          name: z.string().trim().min(1, "Enter the subtopic name").max(200),
          description: optionalText(1000),
          estimatedMinutes: z.number().int().min(1).max(600).optional(),
          expectedSessions: z.number().int().min(1).max(MAX_EXPECTED_SESSIONS).optional(),
          reference: optionalText(500),
        }),
      })
      .optional(),
    reason: reason("A reason for the additional lecture"),
    ...placementFields,
  }),
]);
export type RequiredClassInput = z.infer<typeof requiredClassSchema>;

export const placementPreviewSchema = z.object({
  subjectId: uuid,
  sectionId: uuid,
  academicYear,
  type: z.enum(LECTURE_TYPES),
  date: dateOnly,
  slotId: uuid,
  facultyId: z.string().min(1),
  roomId: optionalUuid,
});

export const lectureChangePreviewSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["RESCHEDULE", "RESTORE"]), date: dateOnly.optional(), slotId: uuid.optional(), roomId: optionalUuid }),
  z.object({ kind: z.literal("ROOM"), roomId: z.union([uuid, z.null()]) }),
  z.object({ kind: z.literal("FACULTY"), facultyId: z.string().min(1, "Select the faculty") }),
]);

export const convertExtraSchema = z.object({ plannedSessionId: uuid, reason: reason("A reason") });

export const restoreSchema = z.object({
  reason: reason("A reason"),
  /** A new placement; the old date and slot are kept when omitted. */
  date: dateOnly.optional(),
  slotId: uuid.optional(),
  roomId: optionalUuid,
});

export const roomChangeSchema = z.object({ roomId: z.union([uuid, z.null()]), reason: reason("A reason") });

export const facultyPreviewSchema = z.object({ facultyId: z.string().min(1, "Select the faculty") });

export const reassignSchema = z.object({ facultyId: z.string().min(1, "Select the faculty"), reason: reason("A reason") });

export const completeSchema = z.object({
  actualDate: dateOnly,
  /** Required for plans without a teaching plan; with one it is derived from the subtopics taught. */
  actualTopic: z.string().trim().min(2, "Record the topic covered").max(300).optional(),
  /** Subtopics covered, in any order and from any planned lecture; `complete: false` records one session of a multi-session subtopic. */
  taughtSubtopics: z.array(z.object({ id: uuid, complete: z.boolean().optional() })).max(30, "Select at most 30 subtopics").optional(),
  noSyllabusTopic: z.boolean().optional(),
  remarks: optionalText(1000),
  facultyConfirmed: z.literal(true, { error: "Confirm that the lecture was conducted" }),
  attendanceSessionId: uuid.optional(),
});

export const notConductedSchema = z.object({ reason: reason("A reason") });

export const issueSchema = z.object({ note: reason("A description of the issue") });

// Alerts --------------------------------------------------------------------------------------

export const alertConfigSchema = z
  .object({
    departmentId: optionalUuid,
    attentionBehindPercent: z.coerce.number().min(0).max(100),
    criticalBehindPercent: z.coerce.number().min(0).max(100),
    criticalCancellations: z.coerce.number().int().min(1).max(100),
    attendanceMarginPercent: z.coerce.number().min(0).max(50),
  })
  .refine((v) => v.criticalBehindPercent >= v.attentionBehindPercent, {
    path: ["criticalBehindPercent"],
    message: "Critical lag must be at least the attention lag",
  });
export type AlertConfigInput = z.infer<typeof alertConfigSchema>;

// Filters -------------------------------------------------------------------------------------

export const filterSchema = z.object({
  plan: z.string().uuid().optional().catch(undefined),
  calendarId: z.string().uuid().optional().catch(undefined),
  dept: z.string().uuid().optional().catch(undefined),
  program: z.string().uuid().optional().catch(undefined),
  year: z.coerce.number().int().min(1990).max(2100).optional().catch(undefined),
  section: z.string().uuid().optional().catch(undefined),
  semester: z.coerce.number().int().min(1).max(20).optional().catch(undefined),
  academicYear: academicYear.optional().catch(undefined),
  subject: z.string().uuid().optional().catch(undefined),
  faculty: z.string().min(1).optional().catch(undefined),
  type: z.enum(LECTURE_TYPES).optional().catch(undefined),
  kind: z.enum(["BASELINE", "EXTRA"]).optional().catch(undefined),
  status: z.enum(["SCHEDULED", "COMPLETED", "CANCELLED", "NOT_CONDUCTED"]).optional().catch(undefined),
  from: dateOnly.optional().catch(undefined),
  to: dateOnly.optional().catch(undefined),
});
export type FilterValues = z.infer<typeof filterSchema>;

/** Paging for the reports. */
export const pageSchema = z.object({ page: z.coerce.number().int().min(1).max(100000).catch(1), pageSize: z.coerce.number().int().min(1).max(200).optional().catch(undefined) });

export const historyQuerySchema = z.object({
  category: z.enum(["timetable", "classes", "faculty_room", "calendar", "plans", "syllabus"]).optional().catch(undefined),
  from: dateOnly.optional().catch(undefined),
  to: dateOnly.optional().catch(undefined),
  section: z.string().uuid().optional().catch(undefined),
  subject: z.string().uuid().optional().catch(undefined),
});

// Section teaching plan -----------------------------------------------------------------------

const lectureTypeEnum = z.enum(["THEORY", "PRACTICAL"]);

export const sectionTopicSchema = z.object({
  name: z.string().trim().min(1, "Enter the topic name").max(200),
  moduleTitle: z.string().trim().min(1).max(200).optional(),
  description: optionalText(1000),
  type: lectureTypeEnum,
  learningOutcomes: optionalText(2000),
  resources: optionalText(2000),
});
export type SectionTopicInput = z.infer<typeof sectionTopicSchema>;

export const sectionTopicPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: optionalText(1000),
  learningOutcomes: optionalText(2000),
  resources: optionalText(2000),
});
export type SectionTopicPatch = z.infer<typeof sectionTopicPatchSchema>;

const plannedLecture = z.number().int().min(1, "Lecture numbers start at 1").max(MAX_LECTURES);

export const sectionSubtopicSchema = z.object({
  name: z.string().trim().min(1, "Enter the subtopic name").max(200),
  description: optionalText(1000),
  /** Defaults to the topic's type. */
  type: lectureTypeEnum.optional(),
  plannedLecture,
  estimatedMinutes: z.number().int().min(1).max(600).optional(),
  reference: optionalText(500),
  expectedSessions: z.number().int().min(1).max(MAX_EXPECTED_SESSIONS).optional(),
});
export type SectionSubtopicInput = z.infer<typeof sectionSubtopicSchema>;

export const sectionSubtopicPatchSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  description: optionalText(1000),
  plannedLecture: plannedLecture.optional(),
  estimatedMinutes: z.number().int().min(1).max(600).optional(),
  reference: optionalText(500),
  expectedSessions: z.number().int().min(1).max(MAX_EXPECTED_SESSIONS).optional(),
});
export type SectionSubtopicPatch = z.infer<typeof sectionSubtopicPatchSchema>;

export const voidProgressSchema = z.object({ reason: reason("A reason for the correction") });

export const classProgressSchema = z.object({
  actualDate: dateOnly,
  note: z.string().trim().max(1000).optional(),
  /** `complete: false` marks a multi-session subtopic as covered in part. */
  subtopics: z.array(z.object({ id: z.string().uuid(), complete: z.boolean().optional() })).max(300).default([]),
  /** Topics taught outside the syllabus. */
  extras: z.array(z.object({ topicName: z.string().trim().min(1, "Enter the topic").max(200), subtopicName: z.string().trim().max(200).optional() })).max(30).default([]),
});
export type ClassProgressInput = z.infer<typeof classProgressSchema>;
