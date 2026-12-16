import { assertPlansReconciled } from "./teaching";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { findConflicts, type GenerationReport } from "./engine";
import { emitScheduleEvent } from "./events";
import { assertCalendarUsable, LIVE_STATUSES, loadBusy, loadCalendarRow, lockSchedule, toCalendarInput, userNames, type Db } from "./data";
import { planGeneration, posKey, scopeKey, scopeOf, scopesOverlap } from "./generation-plan";
import { assertSectionsOfDepartment, assessSetup } from "./readiness";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { isoDate, todayIso, toDbDate, type DraftSummary, type GenerationPreview, type PreviewEntry } from "./shared";
import type { z } from "zod";
import type { generateSchema } from "./schemas";

type Mode = "GENERATE" | "NEW_ONLY";
const modeOf = (params: Prisma.JsonValue): Mode => (typeof params === "object" && params !== null && !Array.isArray(params) && params.mode === "NEW_ONLY" ? "NEW_ONLY" : "GENERATE");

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
    sectionIds: scopeOf(generation),
    basedOnId: generation.basedOnId,
    mode: modeOf(generation.params),
    report: generation.report as unknown as GenerationReport,
    entries,
  };
}

/**
 * The draft being worked on. With a section, the draft that covers it (its own or a department-wide one); without,
 * the newest draft of the calendar, which is what every caller got before drafts could be per section.
 */
export async function getDraft(actor: Actor, calendarId: string, sectionId?: string): Promise<GenerationPreview | null> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  // Drafts are working material for schedulers only.
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const drafts = await prisma.timetableGeneration.findMany({ where: { calendarId, status: "DRAFT" }, orderBy: { version: "desc" }, select: { id: true, sectionId: true, params: true } });
  const found = sectionId ? drafts.find((d) => { const scope = scopeOf(d); return scope === null || scope.includes(sectionId); }) : drafts[0];
  return found ? previewOf(prisma, found.id) : null;
}

/** The most recent published timetable that covers a section (or the whole calendar), as the starting point of a revision. */
export async function latestPublished(actor: Actor, calendarId: string, sectionId?: string): Promise<{ id: string; version: number } | null> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const rows = await prisma.timetableGeneration.findMany({ where: { calendarId, status: "PUBLISHED" }, orderBy: { version: "desc" }, select: { id: true, version: true, sectionId: true, params: true } });
  const found = sectionId ? rows.find((r) => { const scope = scopeOf(r); return scope === null || scope.includes(sectionId); }) : rows[0];
  return found ? { id: found.id, version: found.version } : null;
}

export async function listDrafts(actor: Actor, calendarId: string): Promise<DraftSummary[]> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const rows = await prisma.timetableGeneration.findMany({ where: { calendarId, status: "DRAFT" }, orderBy: { version: "desc" }, include: { _count: { select: { entries: true } } } });
  return rows.map((g) => ({
    id: g.id,
    version: g.version,
    sectionIds: scopeOf(g),
    basedOnId: g.basedOnId,
    mode: modeOf(g.params),
    createdAt: g.createdAt,
    placed: g._count.entries,
    unscheduled: (g.report as unknown as GenerationReport).totals?.unscheduled ?? 0,
  }));
}

interface DraftRequest {
  planIds?: string[];
  fromDate?: string;
  sectionIds?: string[];
  softPreferences?: boolean;
  basedOnId?: string;
  mode?: Mode;
}

/**
 * Builds a DRAFT for a scope: the whole department calendar or selected sections. Only a draft of exactly the same scope
 * is replaced; one that overlaps without being the same must be discarded first, so generating one section can never
 * disturb another section's draft. Published lectures are never involved: only sessions without a live lecture are planned.
 */
async function createDraft(actor: Actor, calendarId: string, request: DraftRequest): Promise<GenerationPreview> {
  const head = await loadCalendarRow(prisma, calendarId);
  await authorizeDepartmentWrite(actor, "CREATE", head.departmentId);
  const scope = request.sectionIds?.length ? [...new Set(request.sectionIds)].sort() : null;
  if (scope) await assertSectionsOfDepartment(head.departmentId, scope);
  const revision = request.basedOnId !== undefined;

  const id = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const calendar = await loadCalendarRow(tx, calendarId);
    assertCalendarUsable(calendar.status);

    const drafts = await tx.timetableGeneration.findMany({ where: { calendarId, status: "DRAFT" }, select: { id: true, version: true, sectionId: true, params: true } });
    const replaced: string[] = [];
    for (const draft of drafts) {
      const other = scopeOf(draft);
      if (scopeKey(other) === scopeKey(scope)) replaced.push(draft.id);
      else if (scopesOverlap(other, scope)) {
        throw AppError.conflict(`A draft (v${draft.version}) already covers ${other ? "some of these sections" : "the whole department calendar"}. Discard it before generating a draft that overlaps it.`);
      }
    }

    const planScope = { planIds: request.planIds, sectionIds: scope };
    // One source of lecture demand: a teaching plan that disagrees with the planned sessions blocks generation.
    const open = await tx.subjectLecturePlan.findMany({
      where: { academicYear: calendar.academicYear, semester: calendar.semester, subject: { departmentId: calendar.departmentId }, ...(request.planIds?.length ? { id: { in: request.planIds } } : {}), ...(scope ? { sectionId: { in: scope } } : {}) },
      select: { id: true },
    });
    await assertPlansReconciled(tx, open.map((p) => p.id));
    const setup = await assessSetup(tx, calendar, planScope);
    if (setup.blockers.length) {
      const [first, ...rest] = setup.blockers;
      throw new AppError("CONFLICT", `Generation is blocked: ${first.message}${rest.length ? ` (and ${rest.length} more problem(s))` : ""}`, { blockers: setup.blockers, warnings: setup.warnings });
    }

    const run = await planGeneration(tx, calendar, { ...planScope, fromDate: request.fromDate, softPreferences: request.softPreferences });
    const { result } = run;
    // The forecast and the draft are the same computation, so generating agrees with the readiness report: with
    // nothing placeable there is nothing to review or publish.
    const wanted = run.inputs.reduce((n, p) => n + p.sessions.length, 0);
    if (wanted > 0 && result.placements.length === 0) {
      const why = result.unscheduled.find((u) => u.cause !== "SEQUENCE_BLOCKED")?.detail ?? "There is no free compatible slot.";
      throw new AppError("CONFLICT", `Generation is blocked: none of the ${wanted} remaining lecture(s) can be placed. ${why}`, { blockers: [{ severity: "BLOCKER", code: "NOTHING_SCHEDULABLE", message: why }], unscheduled: result.unscheduled.length });
    }
    if (revision && result.placements.length + result.unscheduled.length === 0) throw AppError.conflict("Nothing to revise: every required session in this scope already has a lecture.");

    // Regenerating replaces the previous draft of the same scope; published lectures are never involved.
    if (replaced.length) await tx.timetableGeneration.deleteMany({ where: { id: { in: replaced }, status: "DRAFT" } });
    const last = await tx.timetableGeneration.aggregate({ where: { calendarId: calendar.id }, _max: { version: true } });
    const generation = await tx.timetableGeneration.create({
      data: {
        calendarId: calendar.id,
        version: (last._max.version ?? 0) + 1,
        status: "DRAFT",
        sectionId: scope?.length === 1 ? scope[0] : null,
        basedOnId: request.basedOnId ?? null,
        params: { planIds: request.planIds ?? null, fromDate: request.fromDate ?? null, sectionIds: scope, softPreferences: !!request.softPreferences, mode: request.mode ?? "GENERATE" } satisfies Prisma.InputJsonObject,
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
      action: revision ? "TIMETABLE_REVISION_CREATED" : "TIMETABLE_GENERATED",
      targetType: "SCHEDULE",
      targetId: generation.id,
      summary: `${revision ? `Revised published timetable (new sessions only) as draft v${generation.version}` : `Generated draft timetable v${generation.version}`}${scope ? ` for ${scope.length} section(s)` : ""}: ${result.placements.length} placed, ${result.unscheduled.length} unscheduled`,
      changes: { departmentId: calendar.departmentId, placed: result.placements.length, unscheduled: result.unscheduled.length, sectionIds: scope, basedOnId: request.basedOnId ?? null, mode: request.mode ?? "GENERATE", replacedDrafts: replaced.length },
    });
    return generation.id;
  });
  return previewOf(prisma, id);
}

/** Builds a DRAFT proposal for every unscheduled planned session in scope. Nothing is published and no live lecture is touched. */
export async function generateDraft(actor: Actor, input: z.infer<typeof generateSchema>): Promise<GenerationPreview> {
  return createDraft(actor, input.calendarId, input);
}

/**
 * A new draft that follows a published generation: same scope, only sessions that still have no lecture (NEW_ONLY). It
 * records the generation it came from and never moves a published lecture. A later REVISE mode would extend `createDraft`.
 */
export async function generateRevision(actor: Actor, input: { basedOnId: string; mode: "NEW_ONLY"; fromDate?: string; softPreferences?: boolean }): Promise<GenerationPreview> {
  const base = await prisma.timetableGeneration.findUnique({ where: { id: input.basedOnId }, select: { calendarId: true, status: true, sectionId: true, params: true } });
  if (!base) throw AppError.notFound("Timetable not found");
  if (base.status !== "PUBLISHED") throw AppError.conflict("Only a published timetable can be revised");
  const scope = scopeOf(base);
  return createDraft(actor, base.calendarId, { sectionIds: scope ?? undefined, fromDate: input.fromDate, softPreferences: input.softPreferences, basedOnId: input.basedOnId, mode: input.mode });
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
  assertCalendarUsable(calendar.status);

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
