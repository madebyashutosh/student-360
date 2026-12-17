import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { LIVE_STATUSES, loadLectureView, loadPlanCalendar, lockSchedule } from "./data";
import { insertBaselineLecture } from "./management";
import { assertTopicOrder, checkPlacement, emit, validateSlot } from "./placement";
import { assertTeaches } from "./plans";
import type { RequiredClassInput, placementPreviewSchema } from "./schemas";
import type { z } from "zod";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { addRequiredLectureTx } from "./teaching";
import type { Conflict, LectureTypeValue } from "./engine";
import { isoDate, timeRange, type LectureView } from "./shared";

const key = (date: string, minutes: number) => `${date}|${String(minutes).padStart(5, "0")}`;

export interface PlanClassOptions {
  planId: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  facultyId: string;
  theoryRoomId: string | null;
  practicalRoomId: string | null;
  /** True when the plan follows a teaching plan: a new lecture must name the subtopic it covers. */
  structured: boolean;
  /** Planned required sessions that have no live lecture yet. */
  unscheduled: { id: string; sequence: number; type: LectureTypeValue; topic: string; durationMinutes: number | null }[];
  /** Topics a new lecture of a structured plan can be added under. */
  topics: { id: string; name: string; moduleTitle: string | null; type: LectureTypeValue }[];
}

/** What a coordinator can place for a plan: its required sessions still without a lecture, and how a new one would be added. */
export async function getPlanClassOptions(actor: Actor, planId: string): Promise<PlanClassOptions> {
  const plan = await prisma.subjectLecturePlan.findUnique({
    where: { id: planId },
    include: {
      subject: { select: { code: true, name: true, departmentId: true } },
      section: { select: { name: true } },
      sessions: { orderBy: { sequence: "asc" }, include: { lectures: { where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] } }, select: { id: true }, take: 1 } } },
      teachingTopics: { where: { archivedAt: null }, orderBy: { sequence: "asc" }, select: { id: true, name: true, moduleTitle: true, type: true } },
    },
  });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  await authorizeDepartmentWrite(actor, "VIEW", plan.subject.departmentId);
  return {
    planId,
    subjectCode: plan.subject.code,
    subjectName: plan.subject.name,
    sectionName: plan.section.name,
    facultyId: plan.facultyId,
    theoryRoomId: plan.theoryRoomId,
    practicalRoomId: plan.practicalRoomId,
    structured: plan.teachingTopics.length > 0,
    unscheduled: plan.sessions.filter((s) => s.lectures.length === 0).map((s) => ({ id: s.id, sequence: s.sequence, type: s.type, topic: s.topic, durationMinutes: s.durationMinutes })),
    topics: plan.teachingTopics,
  };
}

/**
 * Puts a required class on the timetable. An existing planned session keeps its identity; a new one is first added to the
 * plan's demand (as a flat session or as a subtopic of a structured plan) in the same transaction, so demand and placement
 * succeed or fail together and no separate replan is needed. Faculty, room, section and calendar rules are the shared ones.
 */
export async function placeRequiredClass(actor: Actor, input: RequiredClassInput): Promise<LectureView> {
  const planId =
    input.mode === "NEW"
      ? input.planId
      : (await prisma.plannedLectureSession.findUnique({ where: { id: input.plannedSessionId }, select: { planId: true } }))?.planId;
  if (!planId) throw AppError.notFound("Planned session not found");
  const plan = await prisma.subjectLecturePlan.findUnique({ where: { id: planId }, include: { subject: { select: { code: true, departmentId: true } }, section: { select: { name: true } } } });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  await authorizeDepartmentWrite(actor, "CREATE", plan.subject.departmentId);
  await assertTeaches(prisma, input.facultyId, plan.subjectId, plan.sectionId, plan.academicYear);
  const calendar = await loadPlanCalendar(prisma, plan);
  const roomId = input.roomId ?? null;

  const lectureId = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    let plannedSessionId: string;
    let type: LectureTypeValue;
    // Recorded on the class-addition event (one history line), not as a second plan-level event.
    let demandAdded: "SESSION" | "SUBTOPIC" | null = null;
    if (input.mode === "EXISTING") {
      const planned = await tx.plannedLectureSession.findFirst({ where: { id: input.plannedSessionId, planId } });
      if (!planned) throw AppError.notFound("Planned session not found");
      const live = await tx.lectureSession.count({ where: { plannedSessionId: planned.id, kind: "BASELINE", status: { in: [...LIVE_STATUSES] } } });
      if (live > 0) throw AppError.conflict("This planned session already has a lecture. Reschedule it instead.");
      plannedSessionId = planned.id;
      type = planned.type;
    } else {
      type = input.type;
    }
    const times = await validateSlot(tx, calendar, { type, date: input.date, slotId: input.slotId, roomId, facultyId: input.facultyId, sectionId: plan.sectionId });

    if (input.mode === "NEW") {
      // Insert right after the last required lecture that ends before this one starts, so topic order is preserved.
      const live = await tx.lectureSession.findMany({
        where: { planId, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, plannedSession: { isNot: null } },
        select: { date: true, endMinutes: true, plannedSession: { select: { sequence: true } } },
      });
      const preceding = live.filter((l) => key(isoDate(l.date), l.endMinutes) <= key(input.date, times.startMinutes)).map((l) => l.plannedSession?.sequence ?? 0);
      const added = await addRequiredLectureTx(tx, planId, { type, topic: input.topic, durationMinutes: input.durationMinutes, position: Math.max(0, ...preceding) + 1, structure: input.structure });
      plannedSessionId = added.plannedSessionId;
      demandAdded = added.structured ? "SUBTOPIC" : "SESSION";
    } else {
      plannedSessionId = input.plannedSessionId;
    }

    await assertTopicOrder(tx, { kind: "BASELINE", plannedSessionId, planId }, undefined, input.date, times);
    const reason = input.reason ?? "Planned session scheduled";
    const created = await insertBaselineLecture(tx, actor, {
      plan,
      calendarId: calendar.id,
      plannedSessionId,
      placement: { type, date: input.date, slotId: input.slotId, ...times, roomId },
      facultyId: input.facultyId,
      reason,
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "REQUIRED_CLASS_ADDED",
      targetType: "SCHEDULE",
      targetId: created.id,
      targetLabel: `${plan.subject.code} (${plan.section.name}) on ${input.date}`,
      summary: `${input.mode === "NEW" ? "Added and scheduled a new" : "Scheduled a planned"} required class for ${plan.subject.code} (${plan.section.name}) on ${input.date} ${timeRange(times.startMinutes, times.endMinutes)}`,
      changes: { mode: input.mode, plannedSessionId, reason, demandAdded },
    });
    return created.id;
  });

  const view = await loadLectureView(prisma, lectureId);
  emit("REQUIRED_CLASS_ADDED", [view], `A required class was scheduled: ${view.subjectCode} (${view.sectionName}) on ${view.date}`);
  return view;
}

/**
 * Whether a class could be put on this date and slot, with the same checks placing it applies. Serves the Add Class
 * dialog for both required and extra classes; reads only.
 */
export async function previewPlacement(actor: Actor, input: z.infer<typeof placementPreviewSchema>): Promise<{ ok: boolean; errors: string[]; conflicts: Conflict[] }> {
  const subject = await prisma.subject.findUnique({ where: { id: input.subjectId }, select: { departmentId: true, semester: true } });
  if (!subject) throw AppError.notFound("Subject not found");
  await authorizeDepartmentWrite(actor, "VIEW", subject.departmentId);
  const calendar = await loadPlanCalendar(prisma, { academicYear: input.academicYear, semester: subject.semester, subject: { departmentId: subject.departmentId } });
  const check = await checkPlacement(prisma, calendar, { type: input.type, date: input.date, slotId: input.slotId, roomId: input.roomId ?? null, facultyId: input.facultyId, sectionId: input.sectionId });
  return { ok: check.errors.length === 0 && check.conflicts.length === 0, errors: check.errors, conflicts: check.conflicts };
}
