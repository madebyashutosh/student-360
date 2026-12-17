import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { AUDIT_ACTION_LABELS, type AuditAction } from "@/modules/audit/shared";
import { userNames } from "./data";
import { addDays } from "./engine";
import { lectureChangeWhere, loadChangeViews } from "./progress";
import { authorizeSchedule, departmentScope, isFacultyOnly, isStudentOnly } from "./scope";
import { CHANGE_ACTION_LABELS, PLAN_FACULTY_REASON, PUBLISHED_REASON_PREFIX, STATUS_LABELS, timeRange, type ChangeView, type HistoryCategory, type HistoryEntry, type HistoryFilter } from "./shared";

/**
 * Schedule-level events that live in the generic audit log. Lecture-level events (reschedule, cancel, complete, extra
 * class creation ...) are deliberately absent: they are already `LectureChange` rows, and listing both would show each
 * of them twice.
 */
/**
 * Schedule-level events that live in the generic audit log. Lecture-level events (reschedule, cancel, complete, class
 * additions, extra classes ...) are deliberately absent: they are already `LectureChange` rows, and listing both would show
 * each of them twice. For the same reason the history hides the per-class rows that publishing and plan-level faculty
 * changes write (see PUBLISHED_REASON_PREFIX, PLAN_FACULTY_REASON): the publication and plan event say it once.
 */
export const HISTORY_AUDIT_ACTIONS = [
  "TIMETABLE_GENERATED",
  "TIMETABLE_REVISION_CREATED",
  "TIMETABLE_DRAFT_EDITED",
  "TIMETABLE_PUBLISHED",
  "SCHEDULE_CALENDAR_SAVED",
  "SCHEDULE_CALENDAR_STATUS_CHANGED",
  "SCHEDULE_SECTION_DATES_CREATED",
  "SCHEDULE_SECTION_DATES_UPDATED",
  "SCHEDULE_SECTION_DATES_RESET",
  "SCHEDULE_SECTION_WEEKLY_SAVED",
  "SCHEDULE_CALENDAR_IMPORTED",
  "SCHEDULE_FACULTY_UNAVAILABILITY_SAVED",
  "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED",
  "SCHEDULE_PLAN_SAVED",
  "SCHEDULE_PLAN_DELETED",
  "TEACHING_PLAN_SNAPSHOT_CREATED",
  "TEACHING_PLAN_SECTION_CUSTOMIZED",
  "TEACHING_PROGRESS_CORRECTED",
  "PLAN_FACULTY_PROPAGATED",
] as const satisfies readonly AuditAction[];

const LECTURE_ACTIONS_BY_CATEGORY: Record<HistoryCategory, readonly string[]> = {
  timetable: [],
  classes: ["CREATED", "RESCHEDULED", "CANCELLED", "RESTORED", "COMPLETED", "STATUS_CHANGED", "CONVERTED", "ISSUE_REPORTED"],
  faculty_room: ["REASSIGNED", "ROOM_CHANGED"],
  calendar: [],
  plans: [],
  syllabus: [],
};
const AUDIT_ACTIONS_BY_CATEGORY: Record<HistoryCategory, readonly AuditAction[]> = {
  timetable: ["TIMETABLE_GENERATED", "TIMETABLE_REVISION_CREATED", "TIMETABLE_DRAFT_EDITED", "TIMETABLE_PUBLISHED"],
  classes: [],
  faculty_room: ["PLAN_FACULTY_PROPAGATED"],
  calendar: ["SCHEDULE_CALENDAR_SAVED", "SCHEDULE_CALENDAR_STATUS_CHANGED", "SCHEDULE_SECTION_DATES_CREATED", "SCHEDULE_SECTION_DATES_UPDATED", "SCHEDULE_SECTION_DATES_RESET", "SCHEDULE_SECTION_WEEKLY_SAVED", "SCHEDULE_CALENDAR_IMPORTED", "SCHEDULE_FACULTY_UNAVAILABILITY_SAVED", "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED"],
  plans: ["SCHEDULE_PLAN_SAVED", "SCHEDULE_PLAN_DELETED", "TEACHING_PLAN_SNAPSHOT_CREATED"],
  syllabus: ["TEACHING_PLAN_SECTION_CUSTOMIZED", "TEACHING_PROGRESS_CORRECTED"],
};

const PLAN_TARGETED = new Set<string>(["SCHEDULE_PLAN_SAVED", "SCHEDULE_PLAN_DELETED", "TEACHING_PLAN_SNAPSHOT_CREATED", "TEACHING_PLAN_SECTION_CUSTOMIZED", "TEACHING_PROGRESS_CORRECTED", "PLAN_FACULTY_PROPAGATED"]);
const UNRESOLVED = new Set<string>(["SCHEDULE_FACULTY_UNAVAILABILITY_SAVED", "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED"]);
const GENERATION_TARGETED = new Set<string>(["TIMETABLE_GENERATED", "TIMETABLE_PUBLISHED", "TIMETABLE_REVISION_CREATED", "TIMETABLE_DRAFT_EDITED"]);

const tone = (action: string): HistoryEntry["tone"] =>
  action === "CANCELLED" || action === "ISSUE_REPORTED" || action === "SCHEDULE_PLAN_DELETED" ? "error" : action === "COMPLETED" || action === "TIMETABLE_PUBLISHED" ? "success" : action === "CREATED" || action === "RESTORED" || action === "TIMETABLE_GENERATED" ? "info" : "neutral";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" && value ? value : null);

// Lecture changes -------------------------------------------------------------------------------

/** Before / after of a lecture change, one facet at a time (time, status, faculty, room), only where it changed. */
function lectureDiff(c: ChangeView, rooms: Map<string, string>): { before: string | null; after: string | null } {
  const slot = (date: string | null, start: number | null, end: number | null) => (date ? `${date}${start !== null && end !== null ? ` ${timeRange(start, end)}` : ""}` : null);
  const room = (id: string | null) => (id ? (rooms.get(id) ?? "Unknown room") : "No room");
  const before: string[] = [];
  const after: string[] = [];
  const fromSlot = slot(c.fromDate, c.fromStart, c.fromEnd);
  const toSlot = slot(c.toDate, c.toStart, c.toEnd);
  if (fromSlot !== toSlot && (fromSlot || toSlot)) {
    if (fromSlot) before.push(fromSlot);
    if (toSlot) after.push(toSlot);
  } else if (c.action === "CANCELLED" && fromSlot) before.push(fromSlot);
  if (c.fromStatus !== c.toStatus && (c.fromStatus || c.toStatus)) {
    if (c.fromStatus) before.push(STATUS_LABELS[c.fromStatus]);
    if (c.toStatus) after.push(STATUS_LABELS[c.toStatus]);
  }
  if (c.fromFacultyName || c.toFacultyName) {
    if (c.fromFacultyName) before.push(c.fromFacultyName);
    if (c.toFacultyName) after.push(c.toFacultyName);
  }
  if (c.fromRoom !== c.toRoom && (c.fromRoom || c.toRoom || c.action === "ROOM_CHANGED")) {
    before.push(room(c.fromRoom));
    after.push(room(c.toRoom));
  }
  return { before: before.length ? before.join(" · ") : null, after: after.length ? after.join(" · ") : null };
}

function lectureEntries(changes: Awaited<ReturnType<typeof loadChangeViews>>, rooms: Map<string, string>): HistoryEntry[] {
  return changes.map((c) => ({
    id: `lecture:${c.id}`,
    source: "LECTURE",
    at: c.createdAt,
    actorLabel: c.actorLabel,
    action: c.action,
    actionLabel: CHANGE_ACTION_LABELS[c.action],
    tone: tone(c.action),
    entity: `${c.subjectCode} · ${c.type === "THEORY" ? "Theory" : "Practical"} · Section ${c.sectionName}`,
    ...lectureDiff(c, rooms),
    reason: c.reason,
  }));
}

// Schedule-level events -------------------------------------------------------------------------

interface Resolved {
  departmentId: string | null;
  facultyId: string | null;
  entity: string;
}

/** Department, owning faculty and a readable name for each event's target, resolved at read time so old rows work too. */
async function resolveTargets(rows: { action: string; targetId: string | null }[]): Promise<Map<string, Resolved>> {
  const ids = (match: (action: string) => boolean) => [...new Set(rows.filter((r) => r.targetId && match(r.action)).map((r) => r.targetId as string))];
  const planIds = ids((a) => PLAN_TARGETED.has(a));
  const generationIds = ids((a) => GENERATION_TARGETED.has(a));
  const calendarIds = ids((a) => !PLAN_TARGETED.has(a) && !GENERATION_TARGETED.has(a) && !UNRESOLVED.has(a));
  const [plans, generations, calendars] = await Promise.all([
    planIds.length ? prisma.subjectLecturePlan.findMany({ where: { id: { in: planIds } }, select: { id: true, facultyId: true, subject: { select: { code: true, departmentId: true } }, section: { select: { name: true } } } }) : [],
    generationIds.length ? prisma.timetableGeneration.findMany({ where: { id: { in: generationIds } }, select: { id: true, version: true, calendar: { select: { departmentId: true, academicYear: true, semester: true } } } }) : [],
    calendarIds.length ? prisma.semesterCalendar.findMany({ where: { id: { in: calendarIds } }, select: { id: true, departmentId: true, academicYear: true, semester: true } }) : [],
  ]);
  const out = new Map<string, Resolved>();
  for (const p of plans) out.set(p.id, { departmentId: p.subject.departmentId, facultyId: p.facultyId, entity: `${p.subject.code} · Section ${p.section.name}` });
  for (const g of generations) out.set(g.id, { departmentId: g.calendar.departmentId, facultyId: null, entity: `Timetable v${g.version} · ${g.calendar.academicYear} · Semester ${g.calendar.semester}` });
  for (const c of calendars) out.set(c.id, { departmentId: c.departmentId, facultyId: null, entity: `Calendar ${c.academicYear} · Semester ${c.semester}` });
  return out;
}

const range = (value: unknown): string | null => (isRecord(value) && text(value.startDate) && text(value.endDate) ? `${text(value.startDate)} – ${text(value.endDate)}` : null);

/** A readable before / after where the event recorded one; otherwise the event's own summary is shown as the outcome. */
function auditDiff(changes: unknown, facultyNames: Map<string, string>): { before: string | null; after: string | null } {
  if (!isRecord(changes)) return { before: null, after: null };
  const name = (id: unknown) => (typeof id === "string" ? (facultyNames.get(id) ?? "Unknown faculty") : null);
  if (isRecord(changes.facultyId) && changes.facultyId.from !== undefined) return { before: name(changes.facultyId.from), after: name(changes.facultyId.to) };
  if (typeof changes.from === "string" && typeof changes.to === "string" && facultyNames.has(changes.from)) return { before: name(changes.from), after: name(changes.to) };
  const from = range(changes.from);
  const to = range(changes.to);
  if (from || to) return { before: from, after: to };
  return { before: null, after: null };
}

function facultyIdsIn(changes: unknown): string[] {
  if (!isRecord(changes)) return [];
  const candidates = [isRecord(changes.facultyId) ? changes.facultyId.from : undefined, isRecord(changes.facultyId) ? changes.facultyId.to : undefined, changes.from, changes.to];
  return candidates.filter((v): v is string => typeof v === "string");
}

/**
 * The audit rows the actor may see, as a database filter so paging and counting are exact. Each event targets a plan, a
 * generation or a calendar; the department (or, for faculty-only users, the teaching faculty) of that target decides
 * visibility. Events about a deleted plan carry their department in `changes`.
 */
async function scheduleWhere(actor: Actor, query: HistoryQuery, actions: readonly AuditAction[]): Promise<Prisma.AuditLogWhereInput | null> {
  if (query.lectureId) return null;
  const and: Prisma.AuditLogWhereInput[] = [{ targetType: "SCHEDULE", action: { in: [...actions] } }];
  if (query.from || query.to) and.push({ createdAt: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}), ...(query.to ? { lt: new Date(`${addDays(query.to, 1)}T00:00:00Z`) } : {}) } });
  const scope = departmentScope(actor, "schedule:read");
  const facultyOnly = isFacultyOnly(actor);
  const planWhere: Prisma.SubjectLecturePlanWhereInput = {
    ...(scope ? { subject: { departmentId: { in: scope } } } : {}),
    ...(facultyOnly ? { facultyId: actor.userId } : {}),
    ...(query.planIds ? { id: { in: query.planIds } } : {}),
    ...(query.section ? { sectionId: query.section } : {}),
    ...(query.subject ? { subjectId: query.subject } : {}),
  };
  const narrowed = !!(query.section || query.subject || query.planIds);
  // Plan-level events are visible through their plan; generation and calendar events through their department.
  const plans = scope || facultyOnly || narrowed ? await prisma.subjectLecturePlan.findMany({ where: planWhere, select: { id: true } }) : null;
  const or: Prisma.AuditLogWhereInput[] = [];
  if (plans) or.push({ targetId: { in: plans.map((p) => p.id) } });
  if (!facultyOnly && !narrowed) {
    if (scope) {
      const [generations, calendars] = await Promise.all([
        prisma.timetableGeneration.findMany({ where: { calendar: { departmentId: { in: scope } } }, select: { id: true } }),
        prisma.semesterCalendar.findMany({ where: { departmentId: { in: scope } }, select: { id: true } }),
      ]);
      or.push({ targetId: { in: [...generations.map((g) => g.id), ...calendars.map((c) => c.id)] } });
      for (const departmentId of scope) or.push({ changes: { path: ["departmentId"], equals: departmentId } });
    }
  }
  if (plans && or.length === 0) return null;
  if (or.length) and.push({ OR: or });
  return { AND: and };
}

function scheduleEntries(rows: Awaited<ReturnType<typeof prisma.auditLog.findMany>>, targets: Map<string, Resolved>, names: Map<string, string>): HistoryEntry[] {
  return rows.map((r) => {
    const diff = auditDiff(r.changes, names);
    const t = r.targetId ? targets.get(r.targetId) : undefined;
    return {
      id: `schedule:${r.id}`,
      source: "SCHEDULE" as const,
      at: r.createdAt,
      actorLabel: r.actorLabel ?? "System",
      action: r.action,
      actionLabel: AUDIT_ACTION_LABELS[r.action as AuditAction] ?? r.action,
      tone: tone(r.action),
      entity: t?.entity ?? r.targetLabel ?? "Schedule",
      before: diff.before,
      after: diff.after ?? (diff.before ? null : r.summary),
      reason: isRecord(r.changes) ? text(r.changes.reason) : null,
    };
  });
}

export interface HistoryQuery extends HistoryFilter {
  category?: HistoryCategory;
  /** ISO dates, inclusive. */
  from?: string;
  to?: string;
  section?: string;
  subject?: string;
}

export interface HistoryPage {
  rows: HistoryEntry[];
  total: number;
  page: number;
  pageSize: number;
}

/**
 * The Change History, newest first, one line per event. Lecture changes and schedule events are filtered and counted in the
 * database (never truncated after the fact) and merged by time. Scope follows the viewer: students see nothing, faculty
 * only their own classes and plans, coordinators and deans their departments.
 */
export async function listHistoryPage(actor: Actor, query: HistoryQuery = {}, paging: { page?: number; pageSize?: number } = {}): Promise<HistoryPage> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const pageSize = Math.min(Math.max(paging.pageSize ?? 50, 1), 200);
  const page = Math.max(paging.page ?? 1, 1);
  if (isStudentOnly(actor)) return { rows: [], total: 0, page, pageSize };

  const lectureActions = query.category ? LECTURE_ACTIONS_BY_CATEGORY[query.category] : null;
  const auditActions = query.category ? AUDIT_ACTIONS_BY_CATEGORY[query.category] : HISTORY_AUDIT_ACTIONS;
  const base = lectureChangeWhere(actor, { planIds: query.planIds, lectureId: query.lectureId, sectionId: query.section, subjectId: query.subject });
  const lectureWhere: Prisma.LectureChangeWhereInput | null =
    lectureActions && lectureActions.length === 0
      ? null
      : {
          AND: [
            base,
            ...(lectureActions ? [{ action: { in: lectureActions as never } }] : []),
            ...(query.from || query.to ? [{ createdAt: { ...(query.from ? { gte: new Date(`${query.from}T00:00:00Z`) } : {}), ...(query.to ? { lt: new Date(`${addDays(query.to, 1)}T00:00:00Z`) } : {}) } }] : []),
            // Said once by the publication / plan event, so not repeated per class.
            { NOT: [{ action: "CREATED", reason: { startsWith: PUBLISHED_REASON_PREFIX } }, { action: "REASSIGNED", reason: PLAN_FACULTY_REASON }] },
          ],
        };
  const auditWhere = auditActions.length ? await scheduleWhere(actor, query, auditActions) : null;

  const window = page * pageSize;
  const [lectureTotal, auditTotal, changes, audits] = await Promise.all([
    lectureWhere ? prisma.lectureChange.count({ where: lectureWhere }) : 0,
    auditWhere ? prisma.auditLog.count({ where: auditWhere }) : 0,
    lectureWhere ? loadChangeViews(lectureWhere, { take: window }) : [],
    auditWhere ? prisma.auditLog.findMany({ where: auditWhere, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: window }) : [],
  ]);

  const roomIds = [...new Set(changes.flatMap((c) => [c.fromRoom, c.toRoom]).filter((id): id is string => !!id))];
  const [roomRows, targets, names] = await Promise.all([
    roomIds.length ? prisma.academicRoom.findMany({ where: { id: { in: roomIds } }, select: { id: true, code: true } }) : [],
    resolveTargets(audits),
    userNames(prisma, audits.flatMap((r) => facultyIdsIn(r.changes))),
  ]);
  const merged = [...lectureEntries(changes, new Map(roomRows.map((r) => [r.id, r.code]))), ...scheduleEntries(audits, targets, names)].sort((a, b) => b.at.getTime() - a.at.getTime() || b.id.localeCompare(a.id));
  return { rows: merged.slice((page - 1) * pageSize, page * pageSize), total: lectureTotal + auditTotal, page, pageSize };
}

/** The newest `take` history lines, for places that show a short list (a plan's page, the Overview). */
export async function listHistory(actor: Actor, filter: HistoryFilter = {}, take = 100): Promise<HistoryEntry[]> {
  return (await listHistoryPage(actor, filter, { page: 1, pageSize: take })).rows;
}
