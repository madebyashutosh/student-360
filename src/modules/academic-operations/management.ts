import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { withStudentIdentity } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import type { AuditAction } from "@/modules/audit/shared";
import {
  BusyIndex,
  findConflicts,
  proposeSlot,
  replanPlan,
  type CalendarInput,
  type LectureTypeValue,
  type Placement,
  type ReplanItem,
  type ReplanResult,
} from "./engine";
import { assertFlatPlan, recordTeachingProgress } from "./teaching";
import { emitScheduleEvent, type ScheduleEventType } from "./events";
import {
  LIVE_STATUSES,
  loadBusy,
  loadCalendarRow,
  loadLectureView,
  lockSchedule,
  neighbours,
  toCalendarInput,
  type Db,
} from "./data";
import { assertTeaches } from "./plans";
import type { ExtraClassInput, PlannedSessionInput } from "./schemas";
import { logChange } from "./change-log";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule } from "./scope";
import { isoDate, STATUS_LABELS, timeRange, todayIso, toDbDate, type CancelResolution, type ChangePreview, type ChangeProposal, type LectureView } from "./shared";

type Tx = Prisma.TransactionClient;

interface LectureContext {
  lecture: LectureView;
  calendarId: string;
}

async function loadContext(db: Db, id: string): Promise<LectureContext> {
  const lecture = await loadLectureView(db, id);
  const row = await db.lectureSession.findUniqueOrThrow({ where: { id }, select: { calendarId: true } });
  return { lecture, calendarId: row.calendarId };
}

/** Coordinators and administrators manage any lecture in scope; faculty may act only on their own. */
async function authorizeLectureActor(actor: Actor, lecture: LectureView, action: "EDIT" | "APPROVE"): Promise<void> {
  const identity = withStudentIdentity(actor);
  if (can(identity, "schedule:write", { departmentId: lecture.departmentId })) {
    await authorizeSchedule(actor, action, "schedule:write", { departmentId: lecture.departmentId });
    return;
  }
  if (lecture.facultyId !== actor.userId) throw AppError.forbidden("You can only update your own lectures");
  await authorizeSchedule(actor, "EDIT", "schedule:complete", { departmentId: lecture.departmentId });
}

const describe = (l: Pick<LectureView, "subjectCode" | "sectionName" | "date" | "startMinutes" | "endMinutes">) =>
  `${l.subjectCode} (${l.sectionName}) on ${l.date} ${timeRange(l.startMinutes, l.endMinutes)}`;

async function audit(tx: Tx, actor: Actor, action: AuditAction, lecture: Pick<LectureView, "id" | "subjectCode" | "sectionName" | "date" | "startMinutes" | "endMinutes">, summary: string, changes?: Record<string, unknown>) {
  await recordAudit(tx, { actor: auditActor(actor), action, targetType: "SCHEDULE", targetId: lecture.id, targetLabel: describe(lecture), summary, changes });
}

function emit(type: ScheduleEventType, lectures: Pick<LectureView, "id" | "facultyId" | "sectionId">[], summary: string, extraFaculty: string[] = []): void {
  emitScheduleEvent({
    type,
    lectureIds: lectures.map((l) => l.id),
    facultyIds: [...new Set([...lectures.map((l) => l.facultyId), ...extraFaculty])],
    sectionIds: [...new Set(lectures.map((l) => l.sectionId))],
    summary,
  });
}

// ---------------------------------------------------------------------------------------------
// Placement validation
// ---------------------------------------------------------------------------------------------

async function validateSlot(
  tx: Db,
  calendar: Awaited<ReturnType<typeof loadCalendarRow>>,
  booking: { id?: string; type: LectureTypeValue; date: string; slotId: string; roomId: string | null; facultyId: string; sectionId: string },
): Promise<{ startMinutes: number; endMinutes: number }> {
  const slot = calendar.slots.find((s) => s.id === booking.slotId);
  if (!slot || slot.kind !== "LECTURE") throw AppError.validation("Select a lecture slot of this semester calendar");
  if (booking.date < todayIso()) throw AppError.validation("Lectures cannot be scheduled in the past");
  if (booking.roomId) {
    const room = await tx.academicRoom.findUnique({ where: { id: booking.roomId }, select: { isActive: true } });
    if (!room?.isActive) throw AppError.validation("The selected room is not available");
  }
  const input = toCalendarInput(calendar);
  const busy = await loadBusy(tx, { start: input.startDate, end: input.endDate }, booking.id ? [booking.id] : []);
  const conflicts = findConflicts(input, [{ plannedSessionId: booking.id ?? "new", type: booking.type, date: booking.date, slotId: booking.slotId, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes, roomId: booking.roomId, facultyId: booking.facultyId, sectionId: booking.sectionId }], busy);
  if (conflicts.length) throw new AppError("CONFLICT", conflicts[0].message, conflicts);
  return { startMinutes: slot.startMinutes, endMinutes: slot.endMinutes };
}

/** A required lecture must stay between its neighbours in the plan, so topic order survives every move. */
async function assertTopicOrder(
  tx: Db,
  current: { kind: string; plannedSessionId: string | null; planId: string | null },
  lectureId: string,
  date: string,
  times: { startMinutes: number; endMinutes: number },
): Promise<void> {
  if (current.kind !== "BASELINE" || !current.plannedSessionId || !current.planId) return;
  const { after, before } = await neighbours(tx, current.plannedSessionId, current.planId, lectureId);
  const key = (d: string, m: number) => `${d}|${String(m).padStart(5, "0")}`;
  if (after && key(date, times.startMinutes) < key(after.date, after.endMinutes)) throw AppError.conflict(`This would place the topic before the previous topic (${after.date}). Reschedule the earlier topic first.`);
  if (before && key(date, times.endMinutes) > key(before.date, before.startMinutes)) throw AppError.conflict(`This would place the topic after the next topic (${before.date}). Reschedule the later topic first.`);
}

// ---------------------------------------------------------------------------------------------
// Reschedule
// ---------------------------------------------------------------------------------------------

export async function rescheduleLecture(actor: Actor, id: string, input: { date: string; slotId: string; roomId?: string | null; reason: string }): Promise<LectureView> {
  const { lecture, calendarId } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);
  const calendar = await loadCalendarRow(prisma, calendarId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict(`A ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be rescheduled`);
    const roomId = input.roomId === undefined ? current.roomId : input.roomId;
    const times = await validateSlot(tx, calendar, { id, type: current.type, date: input.date, slotId: input.slotId, roomId, facultyId: current.facultyId, sectionId: current.sectionId });

    await assertTopicOrder(tx, current, id, input.date, times);

    await tx.lectureSession.update({
      where: { id },
      data: { date: toDbDate(input.date), slotId: input.slotId, startMinutes: times.startMinutes, endMinutes: times.endMinutes, roomId, rescheduleCount: { increment: 1 } },
    });
    await logChange(tx, actor, {
      sessionId: id,
      action: "RESCHEDULED",
      fromDate: current.date,
      fromStart: current.startMinutes,
      fromEnd: current.endMinutes,
      fromRoom: current.roomId,
      toDate: toDbDate(input.date),
      toStart: times.startMinutes,
      toEnd: times.endMinutes,
      toRoom: roomId,
      reason: input.reason,
    });
    await audit(tx, actor, "LECTURE_RESCHEDULED", lecture, `Rescheduled ${describe(lecture)} to ${input.date} ${timeRange(times.startMinutes, times.endMinutes)}`, {
      from: { date: lecture.date, start: lecture.startMinutes },
      to: { date: input.date, start: times.startMinutes },
      reason: input.reason,
    });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_RESCHEDULED", [updated], `${describe(lecture)} was moved to ${updated.date} ${timeRange(updated.startMinutes, updated.endMinutes)}`);
  return updated;
}

// ---------------------------------------------------------------------------------------------
// Re-planning (cancel, add classes, shift)
// ---------------------------------------------------------------------------------------------

interface ReplanContext {
  plan: Prisma.SubjectLecturePlanGetPayload<{ include: { subject: { select: { code: true; departmentId: true } } } }>;
  calendar: Awaited<ReturnType<typeof loadCalendarRow>>;
  calendarInput: CalendarInput;
  items: ReplanItem[];
  topics: Map<string, string>;
  busy: Awaited<ReturnType<typeof loadBusy>>;
}

async function buildReplan(db: Db, planId: string, opts: { cancelId?: string; extra?: PlannedSessionInput[] } = {}): Promise<ReplanContext> {
  const plan = await db.subjectLecturePlan.findUnique({ where: { id: planId }, include: { subject: { select: { code: true, departmentId: true } } } });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  const found = await db.semesterCalendar.findUnique({
    where: { departmentId_academicYear_semester: { departmentId: plan.subject.departmentId, academicYear: plan.academicYear, semester: plan.semester } },
    select: { id: true },
  });
  if (!found) throw AppError.validation("There is no semester calendar for this plan yet");
  const calendar = await loadCalendarRow(db, found.id);
  const calendarInput = toCalendarInput(calendar);

  const sessions = await db.plannedLectureSession.findMany({
    where: { planId },
    orderBy: { sequence: "asc" },
    include: { lectures: { where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] } }, select: { id: true, status: true, date: true, slotId: true, startMinutes: true, endMinutes: true } } },
  });
  const today = todayIso();
  const items: ReplanItem[] = [];
  const topics = new Map<string, string>();
  const ownIds: string[] = [];
  for (const s of sessions) {
    topics.set(s.id, s.topic);
    const live = s.lectures[0];
    if (live) ownIds.push(live.id);
    if (!live || live.id === opts.cancelId) {
      items.push({ id: s.id, sequence: s.sequence, type: s.type, state: "UNSCHEDULED" });
      continue;
    }
    const date = isoDate(live.date);
    const position = { date, slotId: live.slotId, startMinutes: live.startMinutes, endMinutes: live.endMinutes };
    items.push({ id: s.id, sequence: s.sequence, type: s.type, state: live.status === "COMPLETED" || date < today ? "FIXED" : "MOVABLE", position });
  }
  let sequence = sessions.length;
  for (const [i, extra] of (opts.extra ?? []).entries()) {
    const id = `new:${i}`;
    topics.set(id, extra.topic);
    items.push({ id, sequence: ++sequence, type: extra.type, state: "UNSCHEDULED" });
  }
  const busy = await loadBusy(db, { start: calendarInput.startDate, end: calendarInput.endDate }, [...ownIds, ...(opts.cancelId ? [opts.cancelId] : [])]);
  return { plan, calendar, calendarInput, items, topics, busy };
}

function runReplan(ctx: ReplanContext, allowShift: boolean): ReplanResult {
  return replanPlan({
    calendar: ctx.calendarInput,
    plan: { planId: ctx.plan.id, subjectId: ctx.plan.subjectId, subjectLabel: ctx.plan.subject.code, sectionId: ctx.plan.sectionId, facultyId: ctx.plan.facultyId, theoryRoomId: ctx.plan.theoryRoomId, practicalRoomId: ctx.plan.practicalRoomId },
    items: ctx.items,
    busy: ctx.busy,
    fromDate: todayIso(),
    allowShift,
  });
}

function toPreview(ctx: ReplanContext, result: ReplanResult): ChangePreview {
  const sequenceOf = new Map(ctx.items.map((i) => [i.id, i.sequence]));
  const proposals: ChangeProposal[] = result.changes.map((c) => ({
    plannedSessionId: c.plannedSessionId,
    kind: c.kind,
    subjectCode: ctx.plan.subject.code,
    sequence: sequenceOf.get(c.plannedSessionId) ?? 0,
    topic: ctx.topics.get(c.plannedSessionId) ?? "",
    type: c.to.type,
    from: c.from,
    to: { date: c.to.date, slotId: c.to.slotId, startMinutes: c.to.startMinutes, endMinutes: c.to.endMinutes, roomId: c.to.roomId },
  }));
  return { proposals, unplaced: result.unplaced.map((u) => ({ plannedSessionId: u.plannedSessionId, sequence: u.sequence, message: u.message })), shifted: result.shifted };
}

async function applyReplan(tx: Tx, actor: Actor, ctx: ReplanContext, changes: ReplanResult["changes"], reason: string): Promise<void> {
  for (const change of changes) {
    const plannedId = change.plannedSessionId;
    const to: Placement = change.to;
    const existing = await tx.lectureSession.findFirst({ where: { plannedSessionId: plannedId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] } } });
    if (change.kind === "MOVED" && existing) {
      await tx.lectureSession.update({
        where: { id: existing.id },
        data: { date: toDbDate(to.date), slotId: to.slotId, startMinutes: to.startMinutes, endMinutes: to.endMinutes, roomId: to.roomId, rescheduleCount: { increment: 1 } },
      });
      await logChange(tx, actor, {
        sessionId: existing.id,
        action: "RESCHEDULED",
        fromDate: existing.date,
        fromStart: existing.startMinutes,
        fromEnd: existing.endMinutes,
        fromRoom: existing.roomId,
        toDate: toDbDate(to.date),
        toStart: to.startMinutes,
        toEnd: to.endMinutes,
        toRoom: to.roomId,
        reason,
      });
      continue;
    }
    if (existing) throw AppError.conflict("A topic in this plan was scheduled by someone else meanwhile. Preview again.");
    const earlier = await tx.lectureSession.findFirst({ where: { plannedSessionId: plannedId }, orderBy: { originalDate: "asc" }, select: { originalDate: true } });
    const created = await tx.lectureSession.create({
      data: {
        kind: "BASELINE",
        plannedSessionId: plannedId,
        planId: ctx.plan.id,
        calendarId: ctx.calendar.id,
        subjectId: ctx.plan.subjectId,
        sectionId: ctx.plan.sectionId,
        semester: ctx.plan.semester,
        academicYear: ctx.plan.academicYear,
        facultyId: ctx.plan.facultyId,
        type: to.type,
        date: toDbDate(to.date),
        slotId: to.slotId,
        startMinutes: to.startMinutes,
        endMinutes: to.endMinutes,
        roomId: to.roomId,
        originalDate: earlier?.originalDate ?? toDbDate(to.date),
        createdById: actor.userId,
      },
    });
    await logChange(tx, actor, { sessionId: created.id, action: "CREATED", toDate: created.date, toStart: to.startMinutes, toEnd: to.endMinutes, toRoom: to.roomId, reason });
  }
}

// Cancel --------------------------------------------------------------------------------------

export async function previewCancel(actor: Actor, id: string, resolution: CancelResolution): Promise<ChangePreview> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "VIEW", lecture.departmentId);
  if (lecture.status !== "SCHEDULED") throw AppError.conflict("Only a scheduled lecture can be cancelled");
  if (resolution === "LEAVE" || !lecture.planId || lecture.kind === "EXTRA") return { proposals: [], unplaced: [], shifted: 0 };
  const ctx = await buildReplan(prisma, lecture.planId, { cancelId: id });
  return toPreview(ctx, runReplan(ctx, resolution === "SHIFT"));
}

export async function cancelLecture(actor: Actor, id: string, input: { reason: string; resolution: CancelResolution }): Promise<{ lecture: LectureView; preview: ChangePreview }> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);
  let preview: ChangePreview = { proposals: [], unplaced: [], shifted: 0 };
  const touched: string[] = [];

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict("Only a scheduled lecture can be cancelled");

    let result: ReplanResult | null = null;
    let ctx: ReplanContext | null = null;
    if (input.resolution !== "LEAVE" && current.planId && current.kind === "BASELINE") {
      ctx = await buildReplan(tx, current.planId, { cancelId: id });
      result = runReplan(ctx, input.resolution === "SHIFT");
      preview = toPreview(ctx, result);
    }

    await tx.lectureSession.update({ where: { id }, data: { status: "CANCELLED" } });
    await logChange(tx, actor, { sessionId: id, action: "CANCELLED", fromDate: current.date, fromStart: current.startMinutes, fromEnd: current.endMinutes, fromRoom: current.roomId, fromStatus: "SCHEDULED", toStatus: "CANCELLED", reason: input.reason });
    await audit(tx, actor, "LECTURE_CANCELLED", lecture, `Cancelled ${describe(lecture)}`, { reason: input.reason, resolution: input.resolution });

    if (ctx && result) {
      await applyReplan(tx, actor, ctx, result.changes, `Replanned after cancelling ${describe(lecture)}`);
      touched.push(...result.changes.map((c) => c.plannedSessionId));
      if (result.shifted > 0) {
        await audit(tx, actor, "SCHEDULE_SHIFTED", lecture, `Shifted ${result.shifted} later session(s) of ${lecture.subjectCode} after a cancellation`, { shifted: result.shifted });
      }
    }
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_CANCELLED", [updated], `${describe(lecture)} was cancelled`);
  return { lecture: updated, preview };
}

// Add classes / shift ---------------------------------------------------------------------------

export async function previewAddClasses(actor: Actor, planId: string, sessions: PlannedSessionInput[], allowShift: boolean): Promise<ChangePreview> {
  const head = await prisma.subjectLecturePlan.findUnique({ where: { id: planId }, select: { subject: { select: { departmentId: true } } } });
  if (!head) throw AppError.notFound("Lecture plan not found");
  await authorizeDepartmentWrite(actor, "VIEW", head.subject.departmentId);
  const ctx = await buildReplan(prisma, planId, { extra: sessions });
  return toPreview(ctx, runReplan(ctx, allowShift));
}

/** Appends topics to the plan and places them in free slots (shifting later sessions only when allowed). */
export async function addClasses(actor: Actor, planId: string, sessions: PlannedSessionInput[], allowShift: boolean): Promise<ChangePreview> {
  const head = await prisma.subjectLecturePlan.findUnique({ where: { id: planId }, select: { subject: { select: { departmentId: true } } } });
  if (!head) throw AppError.notFound("Lecture plan not found");
  await authorizeDepartmentWrite(actor, "CREATE", head.subject.departmentId);

  let preview: ChangePreview = { proposals: [], unplaced: [], shifted: 0 };
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    await assertFlatPlan(tx, planId);
    const last = await tx.plannedLectureSession.aggregate({ where: { planId }, _max: { sequence: true } });
    for (const [i, s] of sessions.entries()) {
      await tx.plannedLectureSession.create({ data: { planId, sequence: (last._max.sequence ?? 0) + i + 1, type: s.type, topic: s.topic, durationMinutes: s.durationMinutes ?? null } });
    }
    const ctx = await buildReplan(tx, planId);
    const result = runReplan(ctx, allowShift);
    preview = toPreview(ctx, result);
    await applyReplan(tx, actor, ctx, result.changes, "Classes added to the lecture plan");
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_PLAN_SAVED",
      targetType: "SCHEDULE",
      targetId: planId,
      summary: `Added ${sessions.length} class(es) to ${ctx.plan.subject.code}: ${result.changes.length} placed, ${result.unplaced.length} unplaced`,
    });
    if (result.shifted > 0) {
      await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_SHIFTED", targetType: "SCHEDULE", targetId: planId, summary: `Shifted ${result.shifted} session(s) of ${ctx.plan.subject.code} to fit added classes` });
    }
  });
  emitScheduleEvent({ type: "SCHEDULE_SHIFTED", lectureIds: [], facultyIds: [], sectionIds: [], summary: `Classes were added to a lecture plan` });
  return preview;
}

/** Fills gaps left by cancelled sessions, moving later sessions only as far as order requires. */
export async function shiftPlan(actor: Actor, planId: string, apply: boolean): Promise<ChangePreview> {
  const head = await prisma.subjectLecturePlan.findUnique({ where: { id: planId }, select: { subject: { select: { departmentId: true } } } });
  if (!head) throw AppError.notFound("Lecture plan not found");
  await authorizeDepartmentWrite(actor, apply ? "EDIT" : "VIEW", head.subject.departmentId);
  if (!apply) {
    const ctx = await buildReplan(prisma, planId);
    return toPreview(ctx, runReplan(ctx, true));
  }
  let preview: ChangePreview = { proposals: [], unplaced: [], shifted: 0 };
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const ctx = await buildReplan(tx, planId);
    const result = runReplan(ctx, true);
    preview = toPreview(ctx, result);
    await applyReplan(tx, actor, ctx, result.changes, "Schedule shifted");
    await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_SHIFTED", targetType: "SCHEDULE", targetId: planId, summary: `Rescheduled ${result.changes.length} session(s) of ${ctx.plan.subject.code}`, changes: { changes: result.changes.length, shifted: result.shifted } });
  });
  emitScheduleEvent({ type: "SCHEDULE_SHIFTED", lectureIds: [], facultyIds: [], sectionIds: [], summary: "A lecture plan was shifted" });
  return preview;
}

/** Suggests the first free slot for a lecture, honouring topic order. Used when proposing a replacement. */
export async function suggestSlot(actor: Actor, id: string): Promise<{ date: string; slotId: string; startMinutes: number; endMinutes: number } | null> {
  const { lecture, calendarId } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "VIEW", lecture.departmentId);
  const calendar = await loadCalendarRow(prisma, calendarId);
  const input = toCalendarInput(calendar);
  const busy = await loadBusy(prisma, { start: input.startDate, end: input.endDate }, [id]);
  const row = await prisma.lectureSession.findUniqueOrThrow({ where: { id }, select: { plannedSessionId: true, planId: true } });
  const { after, before } = row.plannedSessionId && row.planId ? await neighbours(prisma, row.plannedSessionId, row.planId, id) : { after: null, before: null };
  const found = proposeSlot(input, { type: lecture.type, facultyId: lecture.facultyId, sectionId: lecture.sectionId, roomId: lecture.roomId }, busy, todayIso(), after, before);
  return found ? { date: found.date, slotId: found.slotId, startMinutes: found.startMinutes, endMinutes: found.endMinutes } : null;
}

// ---------------------------------------------------------------------------------------------
// Extra classes
// ---------------------------------------------------------------------------------------------

export async function createExtraClass(actor: Actor, input: ExtraClassInput): Promise<LectureView> {
  const [subject, section] = await Promise.all([
    prisma.subject.findUnique({ where: { id: input.subjectId }, select: { departmentId: true, semester: true, isActive: true, code: true } }),
    prisma.section.findUnique({ where: { id: input.sectionId }, select: { name: true } }),
  ]);
  if (!subject?.isActive || !section) throw AppError.validation("Select a valid subject and section");
  await authorizeDepartmentWrite(actor, "CREATE", subject.departmentId);
  await assertTeaches(prisma, input.facultyId, input.subjectId, input.sectionId, input.academicYear);
  const found = await prisma.semesterCalendar.findUnique({
    where: { departmentId_academicYear_semester: { departmentId: subject.departmentId, academicYear: input.academicYear, semester: subject.semester } },
    select: { id: true },
  });
  if (!found) throw AppError.validation("There is no semester calendar for this subject yet");
  const calendar = await loadCalendarRow(prisma, found.id);

  const id = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const times = await validateSlot(tx, calendar, { type: input.type, date: input.date, slotId: input.slotId, roomId: input.roomId ?? null, facultyId: input.facultyId, sectionId: input.sectionId });
    const plan = await tx.subjectLecturePlan.findUnique({
      where: { subjectId_sectionId_academicYear: { subjectId: input.subjectId, sectionId: input.sectionId, academicYear: input.academicYear } },
      select: { id: true },
    });
    const created = await tx.lectureSession.create({
      data: {
        kind: "EXTRA",
        planId: plan?.id ?? null,
        calendarId: calendar.id,
        subjectId: input.subjectId,
        sectionId: input.sectionId,
        semester: subject.semester,
        academicYear: input.academicYear,
        facultyId: input.facultyId,
        type: input.type,
        topic: input.topic,
        date: toDbDate(input.date),
        slotId: input.slotId,
        startMinutes: times.startMinutes,
        endMinutes: times.endMinutes,
        roomId: input.roomId ?? null,
        originalDate: toDbDate(input.date),
        extraReason: input.reason,
        createdById: actor.userId,
      },
    });
    await logChange(tx, actor, { sessionId: created.id, action: "CREATED", toDate: created.date, toStart: times.startMinutes, toEnd: times.endMinutes, toRoom: created.roomId, reason: input.reason });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "EXTRA_CLASS_CREATED",
      targetType: "SCHEDULE",
      targetId: created.id,
      targetLabel: `${subject.code} (${section.name}) on ${input.date}`,
      summary: `Created an extra class for ${subject.code} (${section.name}) on ${input.date}`,
      changes: { reason: input.reason },
    });
    return created.id;
  });
  const view = await loadLectureView(prisma, id);
  emit("EXTRA_CLASS_CREATED", [view], `An extra class was scheduled: ${describe(view)}`);
  return view;
}

/** Counts an extra class towards a required session. Never happens implicitly. */
export async function convertExtraClass(actor: Actor, id: string, input: { plannedSessionId: string; reason: string }): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.kind !== "EXTRA") throw AppError.conflict("Only an extra class can be converted");
    if (current.status !== "SCHEDULED" && current.status !== "COMPLETED") throw AppError.conflict("Only a scheduled or completed extra class can be converted");
    const planned = await tx.plannedLectureSession.findUnique({ where: { id: input.plannedSessionId }, include: { plan: true } });
    if (!planned || planned.plan.subjectId !== current.subjectId || planned.plan.sectionId !== current.sectionId || planned.plan.academicYear !== current.academicYear) {
      throw AppError.validation("Select a planned session of the same subject and section");
    }
    if (planned.type !== current.type) throw AppError.validation("The class type does not match the planned session");
    const live = await tx.lectureSession.count({ where: { plannedSessionId: planned.id, kind: "BASELINE", status: { in: [...LIVE_STATUSES] } } });
    if (live > 0) throw AppError.conflict("That planned session already has a lecture");
    await tx.lectureSession.update({ where: { id }, data: { kind: "BASELINE", plannedSessionId: planned.id, planId: planned.planId } });
    await logChange(tx, actor, { sessionId: id, action: "CONVERTED", reason: input.reason });
    await audit(tx, actor, "EXTRA_CLASS_CONVERTED", lecture, `Counted ${describe(lecture)} as planned session ${planned.sequence}`, { plannedSessionId: planned.id, reason: input.reason });
  });
  return loadLectureView(prisma, id);
}

// ---------------------------------------------------------------------------------------------
// Faculty
// ---------------------------------------------------------------------------------------------

export async function reassignFaculty(actor: Actor, id: string, input: { facultyId: string; reason: string }): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);
  await assertTeaches(prisma, input.facultyId, lecture.subjectId, lecture.sectionId, lecture.academicYear);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict("Only a scheduled lecture can be reassigned");
    if (current.facultyId === input.facultyId) throw AppError.validation("Select a different faculty member");
    const busy = new BusyIndex(await loadBusy(tx, { start: isoDate(current.date), end: isoDate(current.date) }, [id]));
    if (busy.clash({ date: isoDate(current.date), startMinutes: current.startMinutes, endMinutes: current.endMinutes, facultyId: input.facultyId }) === "FACULTY") {
      throw AppError.conflict("The selected faculty member is already teaching at that time");
    }
    await tx.lectureSession.update({ where: { id }, data: { facultyId: input.facultyId } });
    await logChange(tx, actor, { sessionId: id, action: "REASSIGNED", fromFacultyId: current.facultyId, toFacultyId: input.facultyId, reason: input.reason });
    await audit(tx, actor, "LECTURE_REASSIGNED", lecture, `Reassigned ${describe(lecture)} to another faculty member`, { from: current.facultyId, to: input.facultyId, reason: input.reason });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_REASSIGNED", [updated], `${describe(lecture)} was reassigned`, [lecture.facultyId]);
  return updated;
}

export async function completeLecture(
  actor: Actor,
  id: string,
  input: { actualDate: string; actualTopic?: string; remarks?: string; attendanceSessionId?: string; taughtSubtopics?: { id: string; complete?: boolean }[]; noSyllabusTopic?: boolean },
): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeLectureActor(actor, lecture, "EDIT");
  if (input.actualDate > todayIso()) throw AppError.validation("The conducted date cannot be in the future");
  if (input.attendanceSessionId) {
    const session = await prisma.attendanceSession.findUnique({ where: { id: input.attendanceSessionId }, select: { subjectId: true, sectionId: true } });
    if (!session || session.subjectId !== lecture.subjectId || session.sectionId !== lecture.sectionId) throw AppError.validation("The attendance session does not match this lecture");
  }
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict(`This lecture is already ${STATUS_LABELS[current.status].toLowerCase()}`);
    // Syllabus progress is recorded with the completion, so either both happen or neither does.
    const progress = await recordTeachingProgress(tx, actor, lecture, { taughtSubtopics: input.taughtSubtopics, noSyllabusTopic: input.noSyllabusTopic, actualDate: input.actualDate, note: input.remarks });
    const actualTopic = input.actualTopic ?? (progress.topics.length ? progress.topics.join("; ").slice(0, 300) : input.noSyllabusTopic ? "No syllabus topic taught" : null);
    if (!actualTopic) throw AppError.validation("Record the topic covered");
    await tx.lectureSession.update({
      where: { id },
      data: {
        status: "COMPLETED",
        completedAt: new Date(),
        completedById: actor.userId,
        actualDate: toDbDate(input.actualDate),
        actualTopic,
        remarks: input.remarks ?? null,
        facultyConfirmed: true,
        attendanceSessionId: input.attendanceSessionId ?? null,
      },
    });
    await logChange(tx, actor, { sessionId: id, action: "COMPLETED", fromStatus: "SCHEDULED", toStatus: "COMPLETED", reason: input.remarks ?? null });
    await audit(tx, actor, "LECTURE_COMPLETED", lecture, `Marked ${describe(lecture)} completed`, { actualDate: input.actualDate, actualTopic, unitsRecorded: progress.recorded });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_COMPLETED", [updated], `${describe(lecture)} was completed`);
  return updated;
}

/** Marks a scheduled lecture as not conducted, or reopens a not-conducted one. Cancelled and completed lectures stay as they are. */
export async function setLectureStatus(actor: Actor, id: string, input: { status: "SCHEDULED" | "NOT_CONDUCTED"; reason: string }): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeLectureActor(actor, lecture, "EDIT");
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    const allowed = (current.status === "SCHEDULED" && input.status === "NOT_CONDUCTED") || (current.status === "NOT_CONDUCTED" && input.status === "SCHEDULED");
    if (!allowed) throw AppError.conflict(`A ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be changed to ${STATUS_LABELS[input.status].toLowerCase()}`);
    if (input.status === "SCHEDULED" && current.kind === "BASELINE" && current.plannedSessionId) {
      const live = await tx.lectureSession.count({ where: { plannedSessionId: current.plannedSessionId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, id: { not: id } } });
      if (live > 0) throw AppError.conflict("This topic has since been scheduled again");
    }
    if (input.status === "SCHEDULED") {
      const busy = new BusyIndex(await loadBusy(tx, { start: isoDate(current.date), end: isoDate(current.date) }, [id]));
      const clash = busy.clash({ date: isoDate(current.date), startMinutes: current.startMinutes, endMinutes: current.endMinutes, facultyId: current.facultyId, sectionId: current.sectionId, roomId: current.roomId });
      if (clash) throw AppError.conflict("The slot has since been taken; reschedule instead");
    }
    await tx.lectureSession.update({ where: { id }, data: { status: input.status } });
    await logChange(tx, actor, { sessionId: id, action: "STATUS_CHANGED", fromStatus: current.status, toStatus: input.status, reason: input.reason });
    await audit(tx, actor, "LECTURE_STATUS_CHANGED", lecture, `Changed ${describe(lecture)} to ${STATUS_LABELS[input.status].toLowerCase()}`, { reason: input.reason });
  });
  return loadLectureView(prisma, id);
}

/**
 * Puts a cancelled or not-conducted lecture back on the timetable, in its old slot or a new one. The slot is validated like
 * any other booking. A required lecture cannot come back while its planned session has another live lecture.
 */
export async function restoreLecture(actor: Actor, id: string, input: { reason: string; date?: string; slotId?: string; roomId?: string | null }): Promise<LectureView> {
  const { lecture, calendarId } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);
  const calendar = await loadCalendarRow(prisma, calendarId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "CANCELLED" && current.status !== "NOT_CONDUCTED") throw AppError.conflict(`A ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be restored`);
    if (current.kind === "BASELINE" && current.plannedSessionId) {
      const live = await tx.lectureSession.count({ where: { plannedSessionId: current.plannedSessionId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, id: { not: id } } });
      if (live > 0) throw AppError.conflict("This topic already has a replacement lecture, so this one cannot be restored. Cancel the replacement first.");
    }
    const date = input.date ?? isoDate(current.date);
    const slotId = input.slotId ?? current.slotId;
    const roomId = input.roomId === undefined ? current.roomId : input.roomId;
    const times = await validateSlot(tx, calendar, { id, type: current.type, date, slotId, roomId, facultyId: current.facultyId, sectionId: current.sectionId });
    await assertTopicOrder(tx, current, id, date, times);
    const moved = date !== isoDate(current.date) || slotId !== current.slotId;
    await tx.lectureSession.update({
      where: { id },
      data: { status: "SCHEDULED", date: toDbDate(date), slotId, startMinutes: times.startMinutes, endMinutes: times.endMinutes, roomId, ...(moved ? { rescheduleCount: { increment: 1 } } : {}) },
    });
    await logChange(tx, actor, {
      sessionId: id,
      action: "RESTORED",
      fromDate: current.date,
      fromStart: current.startMinutes,
      fromEnd: current.endMinutes,
      fromRoom: current.roomId,
      fromStatus: current.status,
      toDate: toDbDate(date),
      toStart: times.startMinutes,
      toEnd: times.endMinutes,
      toRoom: roomId,
      toStatus: "SCHEDULED",
      reason: input.reason,
    });
    await audit(tx, actor, "LECTURE_RESTORED", lecture, `Restored ${describe(lecture)}${moved ? ` to ${date} ${timeRange(times.startMinutes, times.endMinutes)}` : ""}`, { from: current.status, moved, reason: input.reason });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_RESTORED", [updated], `${describe(lecture)} was restored`);
  return updated;
}

/** Moves a scheduled lecture to another room or lab (or clears the room) without touching its time. */
export async function changeRoom(actor: Actor, id: string, input: { roomId: string | null; reason: string }): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict(`The room of a ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be changed`);
    if (current.roomId === input.roomId) throw AppError.validation("Select a different room");
    if (input.roomId) {
      const room = await tx.academicRoom.findUnique({ where: { id: input.roomId }, select: { isActive: true, departmentId: true } });
      if (!room?.isActive) throw AppError.validation("The selected room is not available");
      if (room.departmentId && room.departmentId !== lecture.departmentId) throw AppError.validation("The selected room belongs to another department");
      const date = isoDate(current.date);
      const busy = new BusyIndex(await loadBusy(tx, { start: date, end: date }, [id]));
      if (busy.clash({ date, startMinutes: current.startMinutes, endMinutes: current.endMinutes, roomId: input.roomId }) === "ROOM") throw AppError.conflict("The selected room is already booked at that time");
    }
    await tx.lectureSession.update({ where: { id }, data: { roomId: input.roomId } });
    await logChange(tx, actor, { sessionId: id, action: "ROOM_CHANGED", fromRoom: current.roomId, toRoom: input.roomId, reason: input.reason });
    await audit(tx, actor, "LECTURE_ROOM_CHANGED", lecture, `Changed the room of ${describe(lecture)}`, { from: current.roomId, to: input.roomId, reason: input.reason });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_ROOM_CHANGED", [updated], `${describe(lecture)} moved to another room`);
  return updated;
}

export async function reportLectureIssue(actor: Actor, id: string, note: string): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeLectureActor(actor, lecture, "EDIT");
  await prisma.$transaction(async (tx) => {
    await tx.lectureSession.update({ where: { id }, data: { issueReport: note } });
    await logChange(tx, actor, { sessionId: id, action: "ISSUE_REPORTED", reason: note });
    await audit(tx, actor, "LECTURE_STATUS_CHANGED", lecture, `Reported an issue on ${describe(lecture)}`, { note });
  });
  return loadLectureView(prisma, id);
}
