import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import {
  BusyIndex,
  proposeSlot,
  replanPlan,
  type CalendarInput,
  type Conflict,
  type Placement,
  type ReplanItem,
  type ReplanResult,
} from "./engine";
import { recordTeachingProgress } from "./teaching";
import { LIVE_STATUSES, loadBusy, loadCalendarRow, loadLectureView, loadPlanCalendar, lockSchedule, neighbours, toCalendarInput, type Db } from "./data";
import { assertTeaches } from "./plans";
import type { ExtraClassInput } from "./schemas";
import { logChange } from "./change-log";
import { assertTopicOrder, audit, authorizeLectureActor, checkPlacement, describe, emit, isManager, loadContext, roomIssue, topicOrderIssue, validateSlot } from "./placement";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { isoDate, STATUS_LABELS, timeRange, todayIso, toDbDate, type CancelResolution, type ChangePreview, type ChangeProposal, type LectureView } from "./shared";

type Tx = Prisma.TransactionClient;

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

async function buildReplan(db: Db, planId: string, opts: { cancelId?: string } = {}): Promise<ReplanContext> {
  const plan = await db.subjectLecturePlan.findUnique({ where: { id: planId }, include: { subject: { select: { code: true, departmentId: true } } } });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  const calendar = await loadPlanCalendar(db, plan);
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

/**
 * Creates the live lecture of a planned session. The original date survives earlier (cancelled) lectures of the same
 * session so planned-versus-actual pace stays measurable. Shared by replanning and by placing a required class.
 */
export async function insertBaselineLecture(
  tx: Tx,
  actor: Actor,
  input: {
    plan: { id: string; subjectId: string; sectionId: string; semester: number; academicYear: string };
    calendarId: string;
    plannedSessionId: string;
    placement: Pick<Placement, "type" | "date" | "slotId" | "startMinutes" | "endMinutes" | "roomId">;
    facultyId: string;
    reason: string;
  },
) {
  const { plan, placement } = input;
  const earlier = await tx.lectureSession.findFirst({ where: { plannedSessionId: input.plannedSessionId }, orderBy: { originalDate: "asc" }, select: { originalDate: true } });
  const created = await tx.lectureSession.create({
    data: {
      kind: "BASELINE",
      plannedSessionId: input.plannedSessionId,
      planId: plan.id,
      calendarId: input.calendarId,
      subjectId: plan.subjectId,
      sectionId: plan.sectionId,
      semester: plan.semester,
      academicYear: plan.academicYear,
      facultyId: input.facultyId,
      type: placement.type,
      date: toDbDate(placement.date),
      slotId: placement.slotId,
      startMinutes: placement.startMinutes,
      endMinutes: placement.endMinutes,
      roomId: placement.roomId,
      originalDate: earlier?.originalDate ?? toDbDate(placement.date),
      createdById: actor.userId,
    },
  });
  await logChange(tx, actor, { sessionId: created.id, action: "CREATED", toDate: created.date, toStart: placement.startMinutes, toEnd: placement.endMinutes, toRoom: placement.roomId, reason: input.reason });
  return created;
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
    await insertBaselineLecture(tx, actor, { plan: ctx.plan, calendarId: ctx.calendar.id, plannedSessionId: plannedId, placement: to, facultyId: ctx.plan.facultyId, reason });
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

/** Marks a scheduled lecture as not conducted. Bringing it back is `restoreLecture`, the one place a lecture returns to the timetable. */
export async function markNotConducted(actor: Actor, id: string, input: { reason: string }): Promise<LectureView> {
  const { lecture } = await loadContext(prisma, id);
  await authorizeLectureActor(actor, lecture, "EDIT");
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "SCHEDULED") throw AppError.conflict(`A ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be marked as not conducted`);
    await tx.lectureSession.update({ where: { id }, data: { status: "NOT_CONDUCTED" } });
    await logChange(tx, actor, { sessionId: id, action: "STATUS_CHANGED", fromStatus: "SCHEDULED", toStatus: "NOT_CONDUCTED", reason: input.reason });
    await audit(tx, actor, "LECTURE_STATUS_CHANGED", lecture, `Marked ${describe(lecture)} as not conducted`, { reason: input.reason });
  });
  const updated = await loadLectureView(prisma, id);
  emit("LECTURE_CANCELLED", [updated], `${describe(lecture)} was not conducted`);
  return updated;
}

/**
 * Puts a cancelled or not-conducted lecture back on the timetable, in its old slot or a new one. The slot is validated like
 * any other booking. A required lecture cannot come back while its planned session has another live lecture.
 */
export async function restoreLecture(actor: Actor, id: string, input: { reason: string; date?: string; slotId?: string; roomId?: string | null }): Promise<LectureView> {
  const { lecture, calendarId } = await loadContext(prisma, id);
  await authorizeLectureActor(actor, lecture, "EDIT");
  // A faculty member may only undo their own "not conducted" in place; moving a class is a manager decision.
  const manager = isManager(actor, lecture.departmentId);
  if (!manager && (input.date !== undefined || input.slotId !== undefined || input.roomId !== undefined)) throw AppError.forbidden("Only a schedule manager can restore a class to a different time or room");
  const calendar = await loadCalendarRow(prisma, calendarId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id } });
    if (current.status !== "CANCELLED" && current.status !== "NOT_CONDUCTED") throw AppError.conflict(`A ${STATUS_LABELS[current.status].toLowerCase()} lecture cannot be restored`);
    if (!manager && current.status !== "NOT_CONDUCTED") throw AppError.forbidden("Only a schedule manager can restore a cancelled class");
    if (current.kind === "BASELINE" && current.plannedSessionId) {
      const live = await tx.lectureSession.count({ where: { plannedSessionId: current.plannedSessionId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, id: { not: id } } });
      if (live > 0) throw AppError.conflict("This topic already has a replacement lecture, so this one cannot be restored. Cancel the replacement first.");
    }
    const date = input.date ?? isoDate(current.date);
    const slotId = input.slotId ?? current.slotId;
    const roomId = input.roomId === undefined ? current.roomId : input.roomId;
    const moved = date !== isoDate(current.date) || slotId !== current.slotId;
    // Putting a class back exactly where it was is not scheduling into the past; the booking is still checked for clashes.
    const times = await validateSlot(tx, calendar, { id, type: current.type, date, slotId, roomId, facultyId: current.facultyId, sectionId: current.sectionId }, { allowPast: !moved });
    await assertTopicOrder(tx, current, id, date, times);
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
      const problem = await roomIssue(tx, lecture.departmentId, input.roomId);
      if (problem) throw AppError.validation(problem);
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

// ---------------------------------------------------------------------------------------------
// Dry run of a change
// ---------------------------------------------------------------------------------------------

export type LectureChangeRequest =
  | { kind: "RESCHEDULE" | "RESTORE"; date?: string; slotId?: string; roomId?: string | null }
  | { kind: "ROOM"; roomId: string | null }
  | { kind: "FACULTY"; facultyId: string };

export interface LectureChangePreview {
  current: { date: string; slotId: string; startMinutes: number; endMinutes: number; roomId: string | null; facultyId: string };
  proposed: { date: string; slotId: string; startMinutes: number; endMinutes: number; roomId: string | null; facultyId: string } | null;
  /** Problems with the request itself, such as a date in the past. */
  errors: string[];
  /** Clashes with the calendar, other classes or faculty unavailability. Nothing is moved to resolve them. */
  conflicts: Conflict[];
  /** The neighbouring required lecture that the move would run into, if any. */
  affected: { date: string; startMinutes: number; message: string }[];
  ok: boolean;
}

/**
 * What a reschedule, restore, room change or faculty change would run into, using the same checks the change itself
 * applies. Reads only; the write path re-validates inside its transaction.
 */
export async function previewLectureChange(actor: Actor, id: string, change: LectureChangeRequest): Promise<LectureChangePreview> {
  const { lecture, calendarId } = await loadContext(prisma, id);
  await authorizeDepartmentWrite(actor, "VIEW", lecture.departmentId);
  const row = await prisma.lectureSession.findUniqueOrThrow({ where: { id }, select: { kind: true, plannedSessionId: true, planId: true } });
  const calendar = await loadCalendarRow(prisma, calendarId);
  const current = { date: lecture.date, slotId: lecture.slotId, startMinutes: lecture.startMinutes, endMinutes: lecture.endMinutes, roomId: lecture.roomId, facultyId: lecture.facultyId };

  const target = {
    date: change.kind === "RESCHEDULE" || change.kind === "RESTORE" ? (change.date ?? current.date) : current.date,
    slotId: change.kind === "RESCHEDULE" || change.kind === "RESTORE" ? (change.slotId ?? current.slotId) : current.slotId,
    roomId: change.kind === "ROOM" ? change.roomId : change.kind === "FACULTY" ? current.roomId : change.roomId === undefined ? current.roomId : change.roomId,
    facultyId: change.kind === "FACULTY" ? change.facultyId : current.facultyId,
  };
  const moved = target.date !== current.date || target.slotId !== current.slotId;
  const check = await checkPlacement(prisma, calendar, { id, type: lecture.type, sectionId: lecture.sectionId, ...target }, { allowPast: change.kind !== "RESCHEDULE" && !moved });
  const errors = [...check.errors];
  if (change.kind === "FACULTY" && change.facultyId === current.facultyId) errors.push("Select a different faculty member");
  const affected: LectureChangePreview["affected"] = [];
  if (check.times && (change.kind === "RESCHEDULE" || change.kind === "RESTORE")) {
    const issue = await topicOrderIssue(prisma, row, id, target.date, check.times);
    if (issue) {
      const { after, before } = await neighbours(prisma, row.plannedSessionId ?? "", row.planId ?? "", id);
      const neighbour = issue.includes("previous") ? after : before;
      affected.push({ date: neighbour?.date ?? target.date, startMinutes: neighbour?.startMinutes ?? 0, message: issue });
    }
  }
  const proposed = check.times ? { ...target, ...check.times } : null;
  return { current, proposed, errors, conflicts: check.conflicts, affected, ok: errors.length === 0 && check.conflicts.length === 0 && affected.length === 0 };
}
