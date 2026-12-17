import { assertPlansReconciled } from "./teaching";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { findConflicts, weekStart, type BusyInterval, type GenerationReport } from "./engine";
import { emitScheduleEvent } from "./events";
import { assertCalendarUsable, LIVE_STATUSES, loadBusy, loadCalendarRow, lockSchedule, toCalendarInput, userNames, type Db } from "./data";
import { planGeneration, posKey, scopeKey, scopeOf, scopesOverlap } from "./generation-plan";
import { assertSectionsOfDepartment, assessSetup } from "./readiness";
import { checkPlacement, orderIssue, type Position } from "./placement";
import { actorLabel, auditActor, authorizeDepartmentWrite } from "./scope";
import { isoDate, PUBLISHED_REASON_PREFIX, todayIso, toDbDate, type DraftSummary, type GenerationPreview, type PreviewEntry, type PublishPreview } from "./shared";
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

// Draft editing ------------------------------------------------------------------------------------

const draftInclude = {
  entries: {
    include: {
      slot: { select: { startMinutes: true, endMinutes: true } },
      plannedSession: { select: { id: true, sequence: true, type: true, plan: { select: { id: true, subjectId: true, sectionId: true, semester: true, academicYear: true, facultyId: true } } } },
    },
  },
} satisfies Prisma.TimetableGenerationInclude;

type DraftRow = Prisma.TimetableGenerationGetPayload<{ include: typeof draftInclude }>;

async function loadDraft(db: Db, generationId: string): Promise<DraftRow> {
  const generation = await db.timetableGeneration.findUnique({ where: { id: generationId }, include: draftInclude });
  if (!generation) throw AppError.notFound("Timetable draft not found");
  if (generation.status !== "DRAFT") throw AppError.conflict("This draft is no longer available");
  return generation;
}

const busyOf = (e: DraftRow["entries"][number]): BusyInterval => ({ date: isoDate(e.date), startMinutes: e.slot.startMinutes, endMinutes: e.slot.endMinutes, facultyId: e.plannedSession.plan.facultyId, sectionId: e.plannedSession.plan.sectionId, roomId: e.roomId });

/** Totals and per-subject distribution follow the entries that remain, so the report always describes the draft as it is now. */
function refreshReport(report: GenerationReport, placed: { planId: string; type: string; date: string }[]): GenerationReport {
  const perSubject = report.perSubject.map((s) => {
    const mine = placed.filter((p) => p.planId === s.planId);
    const perWeek: Record<string, number> = {};
    for (const p of mine) perWeek[weekStart(p.date)] = (perWeek[weekStart(p.date)] ?? 0) + 1;
    const dates = mine.map((p) => p.date).sort();
    return {
      ...s,
      scheduled: mine.length,
      unscheduled: s.required - mine.length,
      theoryScheduled: mine.filter((p) => p.type === "THEORY").length,
      practicalScheduled: mine.filter((p) => p.type === "PRACTICAL").length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      perWeek,
    };
  });
  const totals = {
    ...report.totals,
    scheduled: placed.length,
    unscheduled: report.totals.required - placed.length,
    scheduledTheory: placed.filter((p) => p.type === "THEORY").length,
    scheduledPractical: placed.filter((p) => p.type === "PRACTICAL").length,
  };
  return { ...report, totals, perSubject };
}

const reportOf = (generation: DraftRow): GenerationReport => generation.report as unknown as GenerationReport;

/**
 * Moves one entry of a draft. The new placement is checked like any booking against the published lectures and the other
 * entries of the draft, and must keep the plan's topic order. Nothing else in the draft moves.
 */
export async function moveDraftEntry(actor: Actor, generationId: string, plannedSessionId: string, input: { date: string; slotId: string; roomId?: string | null }): Promise<GenerationPreview> {
  const head = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { calendarId: true } });
  if (!head) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, head.calendarId);
  await authorizeDepartmentWrite(actor, "EDIT", calendar.departmentId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const generation = await loadDraft(tx, generationId);
    const entry = generation.entries.find((e) => e.plannedSessionId === plannedSessionId);
    if (!entry) throw AppError.notFound("This session is not in the draft");
    const plan = entry.plannedSession.plan;
    const roomId = input.roomId === undefined ? entry.roomId : input.roomId;
    const check = await checkPlacement(
      tx,
      await loadCalendarRow(tx, generation.calendarId),
      { type: entry.plannedSession.type, date: input.date, slotId: input.slotId, roomId, facultyId: plan.facultyId, sectionId: plan.sectionId },
      { extraBusy: generation.entries.filter((e) => e.plannedSessionId !== plannedSessionId).map(busyOf) },
    );
    if (check.errors.length) throw AppError.validation(check.errors[0]);
    if (check.conflicts.length || !check.times) throw new AppError("CONFLICT", check.conflicts[0]?.message ?? "The slot is not available", check.conflicts);

    // Neighbours in the plan: live lectures, or the draft's own entries for sessions without one.
    const sessions = await tx.plannedLectureSession.findMany({
      where: { planId: plan.id, id: { not: plannedSessionId } },
      select: { sequence: true, lectures: { where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] } }, select: { date: true, startMinutes: true, endMinutes: true }, take: 1 }, id: true },
    });
    const positions = sessions.flatMap((sess): { sequence: number; pos: Position }[] => {
      const live = sess.lectures[0];
      if (live) return [{ sequence: sess.sequence, pos: { date: isoDate(live.date), startMinutes: live.startMinutes, endMinutes: live.endMinutes } }];
      const planned = generation.entries.find((e) => e.plannedSessionId === sess.id);
      return planned ? [{ sequence: sess.sequence, pos: { date: isoDate(planned.date), startMinutes: planned.slot.startMinutes, endMinutes: planned.slot.endMinutes } }] : [];
    });
    const key = (p: Position) => `${p.date}|${String(p.startMinutes).padStart(5, "0")}`;
    const mine = entry.plannedSession.sequence;
    const after = positions.filter((p) => p.sequence < mine).map((p) => p.pos).sort((a, b) => key(b).localeCompare(key(a)))[0] ?? null;
    const before = positions.filter((p) => p.sequence > mine).map((p) => p.pos).sort((a, b) => key(a).localeCompare(key(b)))[0] ?? null;
    const issue = orderIssue(after, before, input.date, check.times);
    if (issue) throw AppError.conflict(issue);

    await tx.timetableEntry.update({ where: { id: entry.id }, data: { date: toDbDate(input.date), slotId: input.slotId, roomId } });
    const placed = generation.entries.map((e) => ({ planId: e.plannedSession.plan.id, type: e.plannedSession.type, date: e.plannedSessionId === plannedSessionId ? input.date : isoDate(e.date) }));
    await tx.timetableGeneration.update({ where: { id: generationId }, data: { report: refreshReport(reportOf(generation), placed) as unknown as Prisma.InputJsonValue } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TIMETABLE_DRAFT_EDITED",
      targetType: "SCHEDULE",
      targetId: generationId,
      summary: `Moved session ${mine} of draft v${generation.version} from ${isoDate(entry.date)} to ${input.date}`,
      changes: { plannedSessionId, from: { date: isoDate(entry.date), slotId: entry.slotId, roomId: entry.roomId }, to: { date: input.date, slotId: input.slotId, roomId } },
    });
  });
  return previewOf(prisma, generationId);
}

/** Takes one session out of the draft. It never disappears silently: it is listed as unscheduled with the reason given. */
export async function removeDraftEntry(actor: Actor, generationId: string, plannedSessionId: string, input: { reason: string }): Promise<GenerationPreview> {
  const head = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { calendarId: true } });
  if (!head) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, head.calendarId);
  await authorizeDepartmentWrite(actor, "EDIT", calendar.departmentId);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const generation = await loadDraft(tx, generationId);
    const entry = generation.entries.find((e) => e.plannedSessionId === plannedSessionId);
    if (!entry) throw AppError.notFound("This session is not in the draft");
    await tx.timetableEntry.delete({ where: { id: entry.id } });
    const report = reportOf(generation);
    const remaining = generation.entries.filter((e) => e.id !== entry.id).map((e) => ({ planId: e.plannedSession.plan.id, type: e.plannedSession.type, date: isoDate(e.date) }));
    const next = refreshReport(report, remaining);
    next.unscheduled = [
      ...report.unscheduled,
      { plannedSessionId, planId: entry.plannedSession.plan.id, sequence: entry.plannedSession.sequence, type: entry.plannedSession.type, reason: "REMOVED_FROM_DRAFT", message: `Removed from the draft by ${actorLabel(actor)}`, detail: input.reason },
    ];
    await tx.timetableGeneration.update({ where: { id: generationId }, data: { report: next as unknown as Prisma.InputJsonValue } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TIMETABLE_DRAFT_EDITED",
      targetType: "SCHEDULE",
      targetId: generationId,
      summary: `Removed session ${entry.plannedSession.sequence} (${isoDate(entry.date)}) from draft v${generation.version}`,
      changes: { plannedSessionId, date: isoDate(entry.date), reason: input.reason },
    });
  });
  return previewOf(prisma, generationId);
}

// Publishing ---------------------------------------------------------------------------------------

/** The one revalidation of a draft against today's bookings, used by both the preview and the publish itself. */
async function validateDraft(db: Db, calendar: Awaited<ReturnType<typeof loadCalendarRow>>, generation: DraftRow) {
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
  const taken = await db.lectureSession.count({ where: { kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, plannedSessionId: { in: placements.map((p) => p.plannedSessionId) } } });
  const today = todayIso();
  const past = placements.filter((p) => p.date < today).length;
  const busy = await loadBusy(db, { start: calendarInput.startDate, end: calendarInput.endDate });
  return { placements, taken, past, conflicts: findConflicts(calendarInput, placements, busy) };
}

/** What publishing would do now: counts, unscheduled sessions needing acknowledgement, and any conflict that blocks it. */
export async function previewPublish(actor: Actor, generationId: string): Promise<PublishPreview> {
  const head = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { calendarId: true } });
  if (!head) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, head.calendarId);
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const generation = await loadDraft(prisma, generationId);
  const { taken, past, conflicts } = await validateDraft(prisma, calendar, generation);
  const preview = await previewOf(prisma, generationId);
  const report = preview.report;

  const bySection = new Map<string, { sectionId: string; sectionName: string; lectures: number }>();
  const bySubject = new Map<string, PublishPreview["bySubject"][number]>();
  for (const e of preview.entries) {
    const sec = bySection.get(e.sectionId) ?? { sectionId: e.sectionId, sectionName: e.sectionName, lectures: 0 };
    sec.lectures++;
    bySection.set(e.sectionId, sec);
    const sub = bySubject.get(e.planId) ?? { planId: e.planId, subjectCode: e.subjectCode, sectionName: e.sectionName, lectures: 0, first: e.date, last: e.date };
    sub.lectures++;
    if (e.date < sub.first) sub.first = e.date;
    if (e.date > sub.last) sub.last = e.date;
    bySubject.set(e.planId, sub);
  }
  const label = (planId: string) => report.perSubject.find((s) => s.planId === planId)?.subjectLabel ?? "Subject";
  const unscheduled = report.unscheduled.map((u) => ({ plannedSessionId: u.plannedSessionId, subjectLabel: label(u.planId), sequence: u.sequence, type: u.type, reason: u.reason, detail: u.detail ?? u.message }));
  return {
    generationId,
    version: preview.version,
    lectures: preview.entries.length,
    bySection: [...bySection.values()].sort((a, b) => a.sectionName.localeCompare(b.sectionName)),
    bySubject: [...bySubject.values()].sort((a, b) => a.subjectCode.localeCompare(b.subjectCode) || a.sectionName.localeCompare(b.sectionName)),
    unscheduled,
    taken,
    past,
    conflicts,
    canPublish: preview.entries.length > 0 && taken === 0 && past === 0 && conflicts.length === 0,
    requiresAcknowledgement: unscheduled.length > 0,
  };
}

/**
 * Re-validates the draft against the current bookings, then turns it into live lectures in one transaction. Completed,
 * cancelled and other existing lectures are untouched. Sessions that stay unscheduled must be acknowledged.
 */
export async function publishDraft(actor: Actor, generationId: string, opts: { acknowledgeUnscheduled?: boolean } = {}): Promise<{ published: number }> {
  const head = await prisma.timetableGeneration.findUnique({ where: { id: generationId }, select: { calendarId: true } });
  if (!head) throw AppError.notFound("Timetable draft not found");
  const calendar = await loadCalendarRow(prisma, head.calendarId);
  await authorizeDepartmentWrite(actor, "APPROVE", calendar.departmentId);
  assertCalendarUsable(calendar.status);

  const result = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const generation = await tx.timetableGeneration.findUnique({ where: { id: generationId }, include: draftInclude });
    if (!generation || generation.status !== "DRAFT") throw AppError.conflict("This draft is no longer available to publish");
    if (!generation.entries.length) throw AppError.validation("The draft has no lectures to publish");
    const unscheduled = reportOf(generation).unscheduled?.length ?? 0;
    if (unscheduled > 0 && !opts.acknowledgeUnscheduled) throw AppError.validation(`${unscheduled} session(s) stay unscheduled. Review them and acknowledge before publishing.`);

    const { taken, past, conflicts } = await validateDraft(tx, calendar, generation);
    if (taken > 0) throw AppError.conflict("Some topics were scheduled after this draft was generated. Regenerate the timetable.");
    if (past > 0) throw AppError.conflict("Some lectures in this draft are now in the past. Regenerate the timetable.");
    if (conflicts.length) throw new AppError("CONFLICT", `Publishing would create ${conflicts.length} conflict(s). Regenerate the timetable.`, conflicts.slice(0, 20));

    const created = await tx.lectureSession.createManyAndReturn({
      select: { id: true, date: true, startMinutes: true, endMinutes: true, roomId: true },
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
    // Every published lecture starts its own change history, so "original schedule" is always answerable.
    await tx.lectureChange.createMany({
      data: created.map((l) => ({ sessionId: l.id, action: "CREATED" as const, toDate: l.date, toStart: l.startMinutes, toEnd: l.endMinutes, toRoom: l.roomId, reason: `${PUBLISHED_REASON_PREFIX} v${generation.version}`, actorId: actor.userId, actorLabel: actorLabel(actor) })),
    });
    await tx.timetableGeneration.update({ where: { id: generation.id }, data: { status: "PUBLISHED", publishedAt: new Date(), publishedById: actor.userId } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TIMETABLE_PUBLISHED",
      targetType: "SCHEDULE",
      targetId: generation.id,
      summary: `Published timetable v${generation.version} (${generation.entries.length} lectures${unscheduled ? `, ${unscheduled} left unscheduled` : ""})`,
      changes: { lectures: generation.entries.length, unscheduled, acknowledgedUnscheduled: unscheduled > 0 },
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
