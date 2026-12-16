import { assertPlansReconciled } from "./teaching";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { findConflicts, generateTimetable, type GenerationReport, type PlanInput, type Position } from "./engine";
import { emitScheduleEvent } from "./events";
import { LIVE_STATUSES, loadBusy, loadCalendarRow, lockSchedule, toCalendarInput, userNames, type Db } from "./data";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { isoDate, todayIso, toDbDate, type GenerationPreview, type PreviewEntry } from "./shared";
import type { z } from "zod";
import type { generateSchema } from "./schemas";

const posKey = (p: { date: string; startMinutes: number }) => `${p.date}|${String(p.startMinutes).padStart(5, "0")}`;

/** Plans of the calendar's department, academic year and semester that still have sessions without a live lecture. */
async function loadPlanInputs(db: Db, calendar: { departmentId: string; academicYear: string; semester: number }, planIds?: string[]) {
  const plans = await db.subjectLecturePlan.findMany({
    where: {
      academicYear: calendar.academicYear,
      semester: calendar.semester,
      subject: { departmentId: calendar.departmentId },
      ...(planIds?.length ? { id: { in: planIds } } : {}),
    },
    include: {
      subject: { select: { code: true } },
      section: { select: { name: true } },
      sessions: { orderBy: { sequence: "asc" }, include: { lectures: { where: { status: { in: [...LIVE_STATUSES] }, kind: "BASELINE" }, select: { date: true, startMinutes: true, endMinutes: true } } } },
    },
    orderBy: [{ subject: { code: "asc" } }, { section: { name: "asc" } }],
  });

  const inputs: PlanInput[] = [];
  for (const plan of plans) {
    const open = plan.sessions.filter((s) => s.lectures.length === 0);
    if (!open.length) continue;
    const firstOpen = open[0].sequence;
    const earlier = plan.sessions
      .filter((s) => s.sequence < firstOpen)
      .flatMap((s) => s.lectures.map((l) => ({ date: isoDate(l.date), startMinutes: l.startMinutes, endMinutes: l.endMinutes })));
    const after: Position | null = earlier.sort((a, b) => posKey(b).localeCompare(posKey(a)))[0] ?? null;
    inputs.push({
      planId: plan.id,
      subjectId: plan.subjectId,
      subjectLabel: `${plan.subject.code} · ${plan.section.name}`,
      sectionId: plan.sectionId,
      facultyId: plan.facultyId,
      theoryRoomId: plan.theoryRoomId,
      practicalRoomId: plan.practicalRoomId,
      sessions: open.map((s) => ({ id: s.id, sequence: s.sequence, type: s.type })),
      after,
    });
  }
  return { plans, inputs };
}

async function previewOf(db: Db, generationId: string): Promise<GenerationPreview> {
  const generation = await db.timetableGeneration.findUnique({
    where: { id: generationId },
    include: {
      entries: {
        include: {
          plannedSession: { select: { sequence: true, topic: true, type: true, plan: { select: { id: true, facultyId: true, sectionId: true, subject: { select: { code: true, name: true } }, section: { select: { name: true } } } } } },
          slot: { select: { startMinutes: true, endMinutes: true } },
        },
      },
    },
  });
  if (!generation) throw AppError.notFound("Timetable draft not found");
  const names = await userNames(db, generation.entries.map((e) => e.plannedSession.plan.facultyId));
  const entries: PreviewEntry[] = generation.entries
    .map((e) => ({
      plannedSessionId: e.plannedSessionId,
      planId: e.plannedSession.plan.id,
      subjectCode: e.plannedSession.plan.subject.code,
      subjectName: e.plannedSession.plan.subject.name,
      sectionId: e.plannedSession.plan.sectionId,
      sectionName: e.plannedSession.plan.section.name,
      facultyId: e.plannedSession.plan.facultyId,
      facultyName: names.get(e.plannedSession.plan.facultyId) ?? "Unknown faculty",
      sequence: e.plannedSession.sequence,
      topic: e.plannedSession.topic,
      type: e.plannedSession.type,
      date: isoDate(e.date),
      slotId: e.slotId,
      startMinutes: e.slot.startMinutes,
      endMinutes: e.slot.endMinutes,
      roomId: e.roomId,
    }))
    .sort((a, b) => posKey(a).localeCompare(posKey(b)) || a.subjectCode.localeCompare(b.subjectCode));
  return {
    id: generation.id,
    calendarId: generation.calendarId,
    version: generation.version,
    status: generation.status,
    createdAt: generation.createdAt,
    report: generation.report as unknown as GenerationReport,
    entries,
  };
}

export async function getDraft(actor: Actor, calendarId: string): Promise<GenerationPreview | null> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  // Drafts are working material for schedulers only.
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const draft = await prisma.timetableGeneration.findFirst({ where: { calendarId, status: "DRAFT" }, orderBy: { version: "desc" }, select: { id: true } });
  return draft ? previewOf(prisma, draft.id) : null;
}

/** Builds a DRAFT proposal for every unscheduled planned session. Nothing is published and no live lecture is touched. */
export async function generateDraft(actor: Actor, input: z.infer<typeof generateSchema>): Promise<GenerationPreview> {
  const calendar = await loadCalendarRow(prisma, input.calendarId);
  await authorizeDepartmentWrite(actor, "CREATE", calendar.departmentId);
  const id = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const { plans, inputs } = await loadPlanInputs(tx, calendar, input.planIds);
    // One source of lecture demand: a teaching plan that disagrees with the planned sessions blocks generation.
    await assertPlansReconciled(tx, plans.map((p) => p.id));
    const calendarInput = toCalendarInput(calendar);
    const busy = await loadBusy(tx, { start: calendarInput.startDate, end: calendarInput.endDate });
    const today = todayIso();
    const fromDate = input.fromDate && input.fromDate > today ? input.fromDate : today;
    const result = generateTimetable({ calendar: calendarInput, plans: inputs, busy, fromDate });

    // Regenerating replaces the previous draft; published lectures are never involved.
    await tx.timetableGeneration.deleteMany({ where: { calendarId: calendar.id, status: "DRAFT" } });
    const last = await tx.timetableGeneration.aggregate({ where: { calendarId: calendar.id }, _max: { version: true } });
    const generation = await tx.timetableGeneration.create({
      data: {
        calendarId: calendar.id,
        version: (last._max.version ?? 0) + 1,
        status: "DRAFT",
        params: { planIds: input.planIds ?? null, fromDate: input.fromDate ?? null } satisfies Prisma.InputJsonObject,
        report: result.report as unknown as Prisma.InputJsonValue,
        createdById: actor.userId,
      },
    });
    if (result.placements.length) {
      await tx.timetableEntry.createMany({
        data: result.placements.map((p) => ({ generationId: generation.id, plannedSessionId: p.plannedSessionId, date: toDbDate(p.date), slotId: p.slotId, roomId: p.roomId })),
      });
    }
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TIMETABLE_GENERATED",
      targetType: "SCHEDULE",
      targetId: generation.id,
      summary: `Generated draft timetable v${generation.version}: ${result.placements.length} placed, ${result.unscheduled.length} unscheduled`,
      changes: { placed: result.placements.length, unscheduled: result.unscheduled.length },
    });
    return generation.id;
  });
  return previewOf(prisma, id);
}

export async function discardDraft(actor: Actor, generationId: string): Promise<void> {
  const generation = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { id: true, status: true, calendarId: true } });
  if (!generation) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, generation.calendarId);
  await authorizeDepartmentWrite(actor, "EDIT", calendar.departmentId);
  if (generation.status !== "DRAFT") throw AppError.conflict("Only a draft can be discarded");
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const { count } = await tx.timetableGeneration.updateMany({ where: { id: generationId, status: "DRAFT" }, data: { status: "DISCARDED" } });
    if (count === 0) throw AppError.conflict("Only a draft can be discarded");
    await tx.timetableEntry.deleteMany({ where: { generationId } });
  });
}

/** Re-validates the draft against the current bookings, then turns it into live lectures in one transaction. */
export async function publishDraft(actor: Actor, generationId: string): Promise<{ published: number }> {
  const head = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { calendarId: true } });
  if (!head) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, head.calendarId);
  await authorizeDepartmentWrite(actor, "APPROVE", calendar.departmentId);

  const result = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const generation = await tx.timetableGeneration.findUnique({
      where: { id: generationId },
      include: {
        entries: {
          include: {
            slot: { select: { startMinutes: true, endMinutes: true } },
            plannedSession: { select: { id: true, type: true, plan: { select: { id: true, subjectId: true, sectionId: true, semester: true, academicYear: true, facultyId: true } } } },
          },
        },
      },
    });
    if (!generation || generation.status !== "DRAFT") throw AppError.conflict("This draft is no longer available to publish");
    if (!generation.entries.length) throw AppError.validation("The draft has no lectures to publish");

    const taken = await tx.lectureSession.findMany({
      where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, plannedSessionId: { in: generation.entries.map((e) => e.plannedSessionId) } },
      select: { plannedSessionId: true },
    });
    if (taken.length) throw AppError.conflict("Some topics were scheduled after this draft was generated. Regenerate the timetable.");

    const calendarInput = toCalendarInput(calendar);
    const placements = generation.entries.map((e) => ({
      plannedSessionId: e.plannedSessionId,
      type: e.plannedSession.type,
      date: isoDate(e.date),
      slotId: e.slotId,
      startMinutes: e.slot.startMinutes,
      endMinutes: e.slot.endMinutes,
      roomId: e.roomId,
      facultyId: e.plannedSession.plan.facultyId,
      sectionId: e.plannedSession.plan.sectionId,
    }));
    const today = todayIso();
    if (placements.some((p) => p.date < today)) throw AppError.conflict("Some lectures in this draft are now in the past. Regenerate the timetable.");
    const busy = await loadBusy(tx, { start: calendarInput.startDate, end: calendarInput.endDate });
    const conflicts = findConflicts(calendarInput, placements, busy);
    if (conflicts.length) {
      throw new AppError("CONFLICT", `Publishing would create ${conflicts.length} conflict(s). Regenerate the timetable.`, conflicts.slice(0, 20));
    }

    await tx.lectureSession.createMany({
      data: generation.entries.map((e) => ({
        kind: "BASELINE" as const,
        plannedSessionId: e.plannedSessionId,
        planId: e.plannedSession.plan.id,
        calendarId: generation.calendarId,
        generationId: generation.id,
        subjectId: e.plannedSession.plan.subjectId,
        sectionId: e.plannedSession.plan.sectionId,
        semester: e.plannedSession.plan.semester,
        academicYear: e.plannedSession.plan.academicYear,
        facultyId: e.plannedSession.plan.facultyId,
        type: e.plannedSession.type,
        date: e.date,
        slotId: e.slotId,
        startMinutes: e.slot.startMinutes,
        endMinutes: e.slot.endMinutes,
        roomId: e.roomId,
        originalDate: e.date,
        createdById: actor.userId,
      })),
    });
    await tx.timetableGeneration.update({ where: { id: generation.id }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TIMETABLE_PUBLISHED",
      targetType: "SCHEDULE",
      targetId: generation.id,
      summary: `Published timetable v${generation.version} (${generation.entries.length} lectures)`,
      changes: { lectures: generation.entries.length },
    });
    return {
      published: generation.entries.length,
      facultyIds: [...new Set(generation.entries.map((e) => e.plannedSession.plan.facultyId))],
      sectionIds: [...new Set(generation.entries.map((e) => e.plannedSession.plan.sectionId))],
    };
  });
  emitScheduleEvent({ type: "TIMETABLE_PUBLISHED", lectureIds: [], facultyIds: result.facultyIds, sectionIds: result.sectionIds, summary: `${result.published} lectures were published` });
  return { published: result.published };
}
