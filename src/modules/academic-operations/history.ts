import { prisma } from "@/lib/db/prisma";
import type { Actor } from "@/lib/permissions/types";
import { AUDIT_ACTION_LABELS, type AuditAction } from "@/modules/audit/shared";
import { userNames } from "./data";
import { listChanges } from "./progress";
import { authorizeSchedule, departmentScope, isFacultyOnly, isStudentOnly } from "./scope";
import { CHANGE_ACTION_LABELS, STATUS_LABELS, timeRange, type ChangeView, type HistoryEntry, type HistoryFilter } from "./shared";

/**
 * Schedule-level events that live in the generic audit log. Lecture-level events (reschedule, cancel, complete, extra
 * class creation ...) are deliberately absent: they are already `LectureChange` rows, and listing both would show each
 * of them twice.
 */
export const HISTORY_AUDIT_ACTIONS = [
  "TIMETABLE_GENERATED",
  "TIMETABLE_PUBLISHED",
  "SCHEDULE_CALENDAR_SAVED",
  "SCHEDULE_SECTION_DATES_CREATED",
  "SCHEDULE_SECTION_DATES_UPDATED",
  "SCHEDULE_SECTION_DATES_RESET",
  "SCHEDULE_PLAN_SAVED",
  "SCHEDULE_PLAN_DELETED",
  "SCHEDULE_SHIFTED",
  "TEACHING_PLAN_SNAPSHOT_CREATED",
  "TEACHING_PLAN_SECTION_CUSTOMIZED",
  "PLAN_FACULTY_PROPAGATED",
  "SCHEDULE_CALENDAR_STATUS_CHANGED",
  "SCHEDULE_SECTION_WEEKLY_SAVED",
  "SCHEDULE_CALENDAR_IMPORTED",
  "TIMETABLE_REVISION_CREATED",
  "SCHEDULE_FACULTY_UNAVAILABILITY_SAVED",
  "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED",
] as const satisfies readonly AuditAction[];

const PLAN_TARGETED = new Set<string>(["SCHEDULE_PLAN_SAVED", "SCHEDULE_PLAN_DELETED", "SCHEDULE_SHIFTED", "TEACHING_PLAN_SNAPSHOT_CREATED", "TEACHING_PLAN_SECTION_CUSTOMIZED", "PLAN_FACULTY_PROPAGATED"]);
const UNRESOLVED = new Set<string>(["SCHEDULE_FACULTY_UNAVAILABILITY_SAVED", "SCHEDULE_FACULTY_UNAVAILABILITY_REMOVED"]);
const GENERATION_TARGETED = new Set<string>(["TIMETABLE_GENERATED", "TIMETABLE_PUBLISHED", "TIMETABLE_REVISION_CREATED"]);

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

async function lectureEntries(actor: Actor, filter: HistoryFilter, take: number): Promise<HistoryEntry[]> {
  const changes = await listChanges(actor, filter, take);
  const roomIds = [...new Set(changes.flatMap((c) => [c.fromRoom, c.toRoom]).filter((id): id is string => !!id))];
  const roomRows = roomIds.length ? await prisma.academicRoom.findMany({ where: { id: { in: roomIds } }, select: { id: true, code: true } }) : [];
  const rooms = new Map(roomRows.map((r) => [r.id, r.code]));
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

async function scheduleEntries(actor: Actor, filter: HistoryFilter, take: number): Promise<HistoryEntry[]> {
  if (filter.lectureId) return [];
  const rows = await prisma.auditLog.findMany({
    where: { targetType: "SCHEDULE", action: { in: [...HISTORY_AUDIT_ACTIONS] }, ...(filter.planIds ? { targetId: { in: filter.planIds } } : {}) },
    orderBy: { createdAt: "desc" },
    // Scope is applied after resolving each target, so read a wider window than the page asks for.
    take: Math.max(take * 4, 200),
  });
  const targets = await resolveTargets(rows);
  const scope = departmentScope(actor, "schedule:read");
  const facultyOnly = isFacultyOnly(actor);
  const visible = rows.filter((r) => {
    const t = r.targetId ? targets.get(r.targetId) : undefined;
    // A deleted plan can no longer be resolved; its audit row carries the department it belonged to.
    const departmentId = t?.departmentId ?? (isRecord(r.changes) ? text(r.changes.departmentId) : null);
    if (facultyOnly) return t?.facultyId === actor.userId;
    if (scope) return !!departmentId && scope.includes(departmentId);
    return true;
  });
  const names = await userNames(prisma, visible.flatMap((r) => facultyIdsIn(r.changes)));
  return visible.slice(0, take).map((r) => {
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

/**
 * The Change History: lecture changes and schedule-level events, newest first, each shown once. Scope follows the
 * viewer: students see nothing, faculty only their own lectures and plans, coordinators and deans their departments.
 */
export async function listHistory(actor: Actor, filter: HistoryFilter = {}, take = 100): Promise<HistoryEntry[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  if (isStudentOnly(actor)) return [];
  const [lecture, schedule] = await Promise.all([lectureEntries(actor, filter, take), scheduleEntries(actor, filter, take)]);
  return [...lecture, ...schedule].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, take);
}
