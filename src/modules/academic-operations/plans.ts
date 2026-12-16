import { getPublishedTeachingTopics, getPublishedTopics } from "@/modules/subjects";
import { assertFlatPlan, createSnapshot } from "./teaching";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  assertDeletionConfirmed,
  buildDeletionPreview,
  cascadeAuditChanges,
  inDeletionTransaction,
  lockRow,
  type DeletionConfirmation,
  type DeletionPreview,
  type DeletionTarget,
} from "@/lib/deletion";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { logChange } from "./change-log";
import { emitScheduleEvent } from "./events";
import { BusyIndex } from "./engine";
import type { PlanInputValues, PlannedSessionInput, UpdatePlanInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, departmentScope, isFacultyOnly, isStudentOnly, studentPlacement, sectionFilter } from "./scope";
import { LIVE_STATUSES, loadBusy, lockSchedule, userNames, type Db } from "./data";
import { isoDate, todayIso, toDbDate, type FacultyImpactItem, type PlanDetail, type PlanFacultyImpact, type PlanSummary } from "./shared";
import { programYear } from "@/modules/institution/shared";

const planInclude = {
  subject: { select: { code: true, name: true, departmentId: true } },
  section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } },
  sessions: { orderBy: { sequence: "asc" }, select: { id: true, sequence: true, type: true } },
} satisfies Prisma.SubjectLecturePlanInclude;
type PlanRow = Prisma.SubjectLecturePlanGetPayload<{ include: typeof planInclude }>;

function summarize(row: PlanRow, names: Map<string, string>, scheduledIds: Set<string>): PlanSummary {
  return {
    id: row.id,
    subjectId: row.subjectId,
    subjectCode: row.subject.code,
    subjectName: row.subject.name,
    departmentId: row.subject.departmentId,
    programLabel: programYear(row.section.program.code, row.section.admissionYear),
    sectionId: row.sectionId,
    sectionName: row.section.name,
    academicYear: row.academicYear,
    semester: row.semester,
    facultyId: row.facultyId,
    facultyName: names.get(row.facultyId) ?? "Unknown faculty",
    theoryRoomId: row.theoryRoomId,
    practicalRoomId: row.practicalRoomId,
    requiredTheory: row.sessions.filter((s) => s.type === "THEORY").length,
    requiredPractical: row.sessions.filter((s) => s.type === "PRACTICAL").length,
    unscheduled: row.sessions.filter((s) => !scheduledIds.has(s.id)).length,
  };
}

async function liveIds(db: Db, planIds: string[]): Promise<Set<string>> {
  const rows = await db.lectureSession.findMany({
    where: { planId: { in: planIds }, kind: "BASELINE", status: { in: [...LIVE_STATUSES] }, plannedSessionId: { not: null } },
    select: { plannedSessionId: true },
  });
  return new Set(rows.flatMap((r) => (r.plannedSessionId ? [r.plannedSessionId] : [])));
}

export interface PlanFilter {
  dept?: string;
  program?: string;
  year?: number;
  section?: string;
  semester?: number;
  academicYear?: string;
  subject?: string;
  faculty?: string;
}

export async function listPlans(actor: Actor, filter: PlanFilter = {}): Promise<PlanSummary[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const where: Prisma.SubjectLecturePlanWhereInput = {
    ...sectionFilter(filter),
    ...(filter.semester ? { semester: filter.semester } : {}),
    ...(filter.academicYear ? { academicYear: filter.academicYear } : {}),
    ...(filter.subject ? { subjectId: filter.subject } : {}),
    ...(filter.faculty ? { facultyId: filter.faculty } : {}),
  };
  const and: Prisma.SubjectLecturePlanWhereInput[] = [];
  if (filter.dept) and.push({ subject: { departmentId: filter.dept } });
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (!placement.sectionId) return [];
    and.push({ sectionId: placement.sectionId });
  } else {
    const scope = departmentScope(actor, "schedule:read");
    if (scope) and.push({ subject: { departmentId: { in: scope } } });
    if (isFacultyOnly(actor)) and.push({ facultyId: actor.userId });
  }
  const rows = await prisma.subjectLecturePlan.findMany({
    where: { ...where, AND: and },
    include: planInclude,
    orderBy: [{ academicYear: "desc" }, { semester: "asc" }, { subject: { code: "asc" } }],
    take: 500,
  });
  const [names, scheduled] = await Promise.all([userNames(prisma, rows.map((r) => r.facultyId)), liveIds(prisma, rows.map((r) => r.id))]);
  return rows.map((r) => summarize(r, names, scheduled));
}

async function loadPlanRow(db: Db, id: string): Promise<PlanRow> {
  const row = await db.subjectLecturePlan.findUnique({ where: { id }, include: planInclude });
  if (!row) throw AppError.notFound("Lecture plan not found");
  return row;
}

export async function getPlan(actor: Actor, id: string): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, id);
  await authorizeSchedule(actor, "VIEW", "schedule:read", { departmentId: row.subject.departmentId });
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (placement.sectionId !== row.sectionId) throw AppError.forbidden();
  }
  if (isFacultyOnly(actor) && row.facultyId !== actor.userId) throw AppError.forbidden();
  const [names, planned] = await Promise.all([
    userNames(prisma, [row.facultyId]),
    prisma.plannedLectureSession.findMany({
      where: { planId: id },
      orderBy: { sequence: "asc" },
      include: { lectures: { where: { status: { in: [...LIVE_STATUSES] } }, select: { id: true, date: true, startMinutes: true, status: true }, take: 1 } },
    }),
  ]);
  const scheduled = new Set(planned.filter((p) => p.lectures.length > 0).map((p) => p.id));
  return {
    ...summarize(row, names, scheduled),
    sessions: planned.map((p) => {
      const live = p.lectures[0];
      return {
        id: p.id,
        sequence: p.sequence,
        type: p.type,
        topic: p.topic,
        durationMinutes: p.durationMinutes,
        lecture: live ? { id: live.id, date: isoDate(live.date), startMinutes: live.startMinutes, status: live.status as "SCHEDULED" | "COMPLETED" } : null,
      };
    }),
  };
}

/** Subject, section and faculty must agree with each other and with the existing teaching assignment. */
async function validateContext(
  db: Db,
  input: { subjectId: string; sectionId: string; academicYear: string; semester: number; facultyId: string },
): Promise<void> {
  const [subject, section] = await Promise.all([
    db.subject.findUnique({ where: { id: input.subjectId }, select: { departmentId: true, semester: true, isActive: true } }),
    db.section.findUnique({ where: { id: input.sectionId }, select: { isActive: true, program: { select: { departmentId: true, isActive: true } } } }),
  ]);
  if (!subject?.isActive) throw AppError.validation("Select an active subject");
  if (!section?.isActive || !section.program.isActive) throw AppError.validation("Select an active section");
  if (section.program.departmentId !== subject.departmentId) throw AppError.validation("The subject and section belong to different departments");
  if (subject.semester !== input.semester) throw AppError.validation(`This subject is taught in semester ${subject.semester}`);
  await assertTeaches(db, input.facultyId, input.subjectId, input.sectionId, input.academicYear);
}

export async function assertTeaches(db: Db, facultyId: string, subjectId: string, sectionId: string, academicYear: string): Promise<void> {
  const assignment = await db.facultySubjectAssignment.findFirst({ where: { facultyId, subjectId, sectionId, academicYear }, select: { id: true } });
  if (!assignment) throw AppError.validation("This faculty member is not assigned to the subject and section for the academic year. Assign them in Attendance first.");
}

/** Faculty who teach the subject to the section in the academic year, i.e. those the write operations accept. */
export async function listEligibleFaculty(actor: Actor, input: { subjectId: string; sectionId: string; academicYear: string }): Promise<{ id: string; name: string }[]> {
  const subject = await prisma.subject.findUnique({ where: { id: input.subjectId }, select: { departmentId: true } });
  if (!subject) throw AppError.notFound("Subject not found");
  await authorizeDepartmentWrite(actor, "VIEW", subject.departmentId);
  const rows = await prisma.facultySubjectAssignment.findMany({ where: input, select: { facultyId: true } });
  const names = await userNames(prisma, rows.map((r) => r.facultyId));
  return [...names].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

async function assertRooms(db: Db, theoryRoomId?: string | null, practicalRoomId?: string | null): Promise<void> {
  for (const [id, kind] of [[theoryRoomId, "theory"], [practicalRoomId, "practical"]] as const) {
    if (!id) continue;
    const room = await db.academicRoom.findUnique({ where: { id }, select: { isActive: true } });
    if (!room?.isActive) throw AppError.validation(`The ${kind} room is not available`);
  }
}

function sessionRows(planId: string, sessions: PlannedSessionInput[], from: number) {
  return sessions.map((s, i) => ({ planId, sequence: from + i, type: s.type, topic: s.topic, durationMinutes: s.durationMinutes ?? null }));
}

export async function createPlan(actor: Actor, input: PlanInputValues): Promise<PlanDetail> {
  const subject = await prisma.subject.findUnique({ where: { id: input.subjectId }, select: { departmentId: true } });
  if (!subject) throw AppError.validation("Select an active subject");
  await authorizeDepartmentWrite(actor, "CREATE", subject.departmentId);
  await validateContext(prisma, input);
  await assertRooms(prisma, input.theoryRoomId, input.practicalRoomId);
  const id = await prisma.$transaction(async (tx) => {
    const duplicate = await tx.subjectLecturePlan.findUnique({
      where: { subjectId_sectionId_academicYear: { subjectId: input.subjectId, sectionId: input.sectionId, academicYear: input.academicYear } },
      select: { id: true },
    });
    if (duplicate) throw AppError.conflict("A lecture plan already exists for this subject, section and academic year");
    let sessions = input.sessions;
    let masterTopics: Awaited<ReturnType<typeof getPublishedTeachingTopics>> = [];
    let lectures: Parameters<typeof createSnapshot>[2]["lectures"] = [];
    if (input.versionId) {
      if (sessions.length) throw AppError.validation("Choose either a lecture plan version or a custom list of sessions");
      const topics = await getPublishedTopics(tx, input.versionId, input.subjectId);
      sessions = topics.map((t) => ({ type: t.type, topic: t.topic, durationMinutes: t.durationMinutes ?? undefined }));
      masterTopics = await getPublishedTeachingTopics(tx, input.versionId, input.subjectId);
      lectures = topics.map((t) => ({ type: t.type, topic: t.topic, durationMinutes: t.durationMinutes }));
    }
    const plan = await tx.subjectLecturePlan.create({
      data: {
        versionId: input.versionId ?? null,
        subjectId: input.subjectId,
        sectionId: input.sectionId,
        academicYear: input.academicYear,
        semester: input.semester,
        facultyId: input.facultyId,
        theoryRoomId: input.theoryRoomId ?? null,
        practicalRoomId: input.practicalRoomId ?? null,
        createdById: actor.userId,
      },
    });
    if (masterTopics.length) {
      // The section gets its own copy of the master plan, so later master versions never change it.
      const snapshot = await createSnapshot(tx, plan.id, { topics: masterTopics, lectures });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "TEACHING_PLAN_SNAPSHOT_CREATED",
        targetType: "SCHEDULE",
        targetId: plan.id,
        summary: `Created the section teaching plan from master version ${input.versionId}: ${snapshot.topics} topic(s), ${snapshot.subtopics} subtopic(s), ${snapshot.lectures} planned lecture(s)`,
        changes: { versionId: input.versionId, ...snapshot },
      });
    } else if (sessions.length) await tx.plannedLectureSession.createMany({ data: sessionRows(plan.id, sessions, 1) });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_PLAN_SAVED",
      targetType: "SCHEDULE",
      targetId: plan.id,
      summary: `Created a lecture plan with ${sessions.length} planned session(s)`,
      changes: { subjectId: input.subjectId, sectionId: input.sectionId, academicYear: input.academicYear, sessions: sessions.length, versionId: input.versionId ?? null },
    });
    return plan.id;
  });
  return getPlan(actor, id);
}

/** Future scheduled required lectures of a plan, sorted into those a faculty change may take over and those it must not. */
async function computeFacultyImpact(db: Db, plan: { id: string; facultyId: string }, toFacultyId: string): Promise<PlanFacultyImpact> {
  const [rows, completedUntouched, names] = await Promise.all([
    db.lectureSession.findMany({
      where: { planId: plan.id, kind: "BASELINE", status: "SCHEDULED", date: { gte: toDbDate(todayIso()) } },
      include: { plannedSession: { select: { sequence: true, topic: true } }, changes: { where: { action: "REASSIGNED" }, select: { id: true }, take: 1 } },
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
    }),
    db.lectureSession.count({ where: { planId: plan.id, kind: "BASELINE", status: "COMPLETED" } }),
    userNames(db, [toFacultyId]),
  ]);
  const item = (r: (typeof rows)[number]): FacultyImpactItem => ({
    lectureId: r.id,
    date: isoDate(r.date),
    startMinutes: r.startMinutes,
    endMinutes: r.endMinutes,
    sequence: r.plannedSession?.sequence ?? null,
    topic: r.plannedSession?.topic ?? null,
  });
  // A lecture that no longer follows the plan faculty, or was ever reassigned by hand, is somebody's deliberate choice.
  const following = rows.filter((r) => r.facultyId === plan.facultyId && r.changes.length === 0);
  const overridden = rows.filter((r) => !following.includes(r)).map(item);

  const updatable: FacultyImpactItem[] = [];
  const clashing: FacultyImpactItem[] = [];
  if (following.length) {
    const dates = following.map((r) => isoDate(r.date)).sort();
    const busy = new BusyIndex(await loadBusy(db, { start: dates[0], end: dates[dates.length - 1] }, following.map((r) => r.id)));
    for (const r of following) {
      const clash = busy.clash({ date: isoDate(r.date), startMinutes: r.startMinutes, endMinutes: r.endMinutes, facultyId: toFacultyId });
      (clash ? clashing : updatable).push(item(r));
    }
  }
  return { planId: plan.id, fromFacultyId: plan.facultyId, toFacultyId, toFacultyName: names.get(toFacultyId) ?? "Unknown faculty", updatable, overridden, clashing, completedUntouched };
}

/** Shows what assigning another faculty member to the plan would do to its scheduled lectures. Changes nothing. */
export async function previewPlanFacultyChange(actor: Actor, id: string, facultyId: string): Promise<PlanFacultyImpact> {
  const row = await loadPlanRow(prisma, id);
  await authorizeDepartmentWrite(actor, "VIEW", row.subject.departmentId);
  await assertTeaches(prisma, facultyId, row.subjectId, row.sectionId, row.academicYear);
  if (facultyId === row.facultyId) throw AppError.validation("Select a different faculty member");
  return computeFacultyImpact(prisma, row, facultyId);
}

export async function updatePlan(actor: Actor, id: string, input: UpdatePlanInput): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await assertTeaches(prisma, input.facultyId, row.subjectId, row.sectionId, row.academicYear);
  await assertRooms(prisma, input.theoryRoomId, input.practicalRoomId);
  let propagation: PlanDetail["propagation"];
  let updatedIds: string[] = [];
  let previousFacultyId = row.facultyId;
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    // Decide against the plan as it is now, under the lock, not as it was when the request started.
    const current = await tx.subjectLecturePlan.findUniqueOrThrow({ where: { id }, select: { id: true, facultyId: true } });
    previousFacultyId = current.facultyId;
    const facultyChanged = input.facultyId !== current.facultyId;
    const impact = facultyChanged ? await computeFacultyImpact(tx, current, input.facultyId) : null;
    const propagate = facultyChanged && input.propagate === "FUTURE_UNCHANGED";
    if (propagate && impact && impact.updatable.length > 0 && !input.acknowledgeImpact) {
      throw new AppError(
        "CONFLICT",
        `${impact.updatable.length} scheduled lecture(s) would move to ${impact.toFacultyName}. Review the impact and confirm to continue; completed and individually reassigned lectures are never changed.`,
        { impact },
      );
    }

    await tx.subjectLecturePlan.update({
      where: { id },
      data: { facultyId: input.facultyId, theoryRoomId: input.theoryRoomId ?? null, practicalRoomId: input.practicalRoomId ?? null, updatedById: actor.userId },
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_PLAN_SAVED",
      targetType: "SCHEDULE",
      targetId: id,
      summary: "Updated the plan's faculty and default rooms",
      changes: { facultyId: { from: current.facultyId, to: input.facultyId }, ...(facultyChanged && !propagate && impact ? { lecturesKeepingPreviousFaculty: impact.updatable.length + impact.clashing.length } : {}) },
    });

    if (propagate && impact) {
      updatedIds = impact.updatable.map((i) => i.lectureId);
      for (const item of impact.updatable) {
        await tx.lectureSession.update({ where: { id: item.lectureId }, data: { facultyId: input.facultyId } });
        await logChange(tx, actor, { sessionId: item.lectureId, action: "REASSIGNED", fromFacultyId: current.facultyId, toFacultyId: input.facultyId, reason: "Plan faculty changed" });
      }
      propagation = { updated: updatedIds.length, overridden: impact.overridden.length, clashing: impact.clashing.length };
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "PLAN_FACULTY_PROPAGATED",
        targetType: "SCHEDULE",
        targetId: id,
        targetLabel: `${row.subject.code} · ${row.section.name}`,
        summary: `Applied the new plan faculty to ${updatedIds.length} scheduled lecture(s); ${impact.overridden.length} reassigned and ${impact.clashing.length} clashing lecture(s) were left unchanged`,
        changes: { departmentId: row.subject.departmentId, from: current.facultyId, to: input.facultyId, updated: updatedIds, overridden: impact.overridden.map((i) => i.lectureId), clashing: impact.clashing.map((i) => i.lectureId) },
      });
    }
  });
  if (updatedIds.length) {
    emitScheduleEvent({ type: "LECTURE_REASSIGNED", lectureIds: updatedIds, facultyIds: [previousFacultyId, input.facultyId], sectionIds: [row.sectionId], summary: `${updatedIds.length} lecture(s) of ${row.subject.code} moved to another faculty member` });
  }
  const detail = await getPlan(actor, id);
  return propagation ? { ...detail, propagation } : detail;
}

async function planDeletionTarget(db: Db, id: string): Promise<DeletionTarget> {
  const row = await loadPlanRow(db, id);
  const [entries, lectures, sectionTopics, sectionSubtopics] = await Promise.all([
    db.timetableEntry.findMany({ where: { plannedSession: { planId: id } }, select: { id: true } }),
    db.lectureSession.count({ where: { planId: id } }),
    db.sectionPlanTopic.findMany({ where: { planId: id }, select: { id: true } }),
    db.sectionPlanSubtopic.findMany({ where: { planId: id }, select: { id: true } }),
  ]);
  return {
    type: "lecture_plan",
    id,
    name: `${row.subject.code} · ${row.section.name} · ${row.academicYear}`,
    cascade: [
      { resourceType: "planned_session", label: "Planned sessions", ids: row.sessions.map((s) => s.id) },
      { resourceType: "timetable_entry", label: "Timetable draft entries", ids: entries.map((e) => e.id) },
      { resourceType: "section_plan_topic", label: "Teaching plan topics", ids: sectionTopics.map((t) => t.id) },
      { resourceType: "section_plan_subtopic", label: "Teaching plan subtopics", ids: sectionSubtopics.map((t) => t.id) },
    ],
    blockers: [{ label: "Scheduled or recorded lectures", count: lectures }],
  };
}

export async function previewPlanDeletion(actor: Actor, id: string): Promise<DeletionPreview> {
  const row = await loadPlanRow(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  return buildDeletionPreview(await planDeletionTarget(prisma, id));
}

/** Plans with any lecture history cannot be deleted; cancel or archive instead. Its planned sessions go with it (confirmed via `previewPlanDeletion`). */
export async function deletePlan(actor: Actor, id: string, confirmation?: DeletionConfirmation): Promise<void> {
  const row = await loadPlanRow(prisma, id);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await inDeletionTransaction(async (tx) => {
    await lockSchedule(tx);
    await lockRow(tx, "subject_lecture_plan", id);
    const target = await planDeletionTarget(tx, id);
    if (target.blockers.some((b) => b.count > 0)) throw AppError.conflict("This plan has scheduled or recorded lectures and cannot be deleted");
    assertDeletionConfirmed(target, confirmation);
    await tx.subjectLecturePlan.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_PLAN_DELETED",
      targetType: "SCHEDULE",
      targetId: id,
      summary: `Deleted the lecture plan for ${row.subject.code}`,
      changes: { ...cascadeAuditChanges(target), departmentId: row.subject.departmentId },
    });
  });
}

async function lecturedIds(tx: Db, planId: string): Promise<Set<string>> {
  const rows = await tx.lectureSession.findMany({ where: { planId, plannedSessionId: { not: null } }, select: { plannedSessionId: true } });
  return new Set(rows.flatMap((r) => (r.plannedSessionId ? [r.plannedSessionId] : [])));
}

/** Rewrites 1..n sequence numbers in the given order. Uses a temporary offset to avoid transient clashes. */
async function resequence(tx: Prisma.TransactionClient, orderedIds: string[]): Promise<void> {
  for (let i = 0; i < orderedIds.length; i++) await tx.plannedLectureSession.update({ where: { id: orderedIds[i] }, data: { sequence: i + 1 } });
}

export async function addPlannedSessions(actor: Actor, planId: string, sessions: PlannedSessionInput[], position?: number): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    await assertFlatPlan(tx, planId);
    const existing = await tx.plannedLectureSession.findMany({ where: { planId }, orderBy: { sequence: "asc" }, select: { id: true } });
    const at = Math.min(position ?? existing.length + 1, existing.length + 1);
    const used = await lecturedIds(tx, planId);
    if (existing.slice(at - 1).some((s) => used.has(s.id))) {
      throw AppError.conflict("New topics cannot be inserted before sessions that already have a lecture. Add them at the end or use Schedule Management.");
    }
    const created: string[] = [];
    for (const [i, s] of sessions.entries()) {
      const made = await tx.plannedLectureSession.create({ data: { planId, sequence: 100000 + i, type: s.type, topic: s.topic, durationMinutes: s.durationMinutes ?? null } });
      created.push(made.id);
    }
    const ids = existing.map((e) => e.id);
    ids.splice(at - 1, 0, ...created);
    await resequence(tx, ids);
    await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_PLAN_SAVED", targetType: "SCHEDULE", targetId: planId, summary: `Added ${sessions.length} planned session(s)` });
  });
  return getPlan(actor, planId);
}

export async function updatePlannedSession(actor: Actor, planId: string, sessionId: string, input: PlannedSessionInput): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    await assertFlatPlan(tx, planId);
    const session = await tx.plannedLectureSession.findFirst({ where: { id: sessionId, planId } });
    if (!session) throw AppError.notFound("Planned session not found");
    if (session.type !== input.type && (await lecturedIds(tx, planId)).has(sessionId)) {
      throw AppError.conflict("The type cannot change once the session has been scheduled. Cancel the lecture first.");
    }
    await tx.plannedLectureSession.update({ where: { id: sessionId }, data: { type: input.type, topic: input.topic, durationMinutes: input.durationMinutes ?? null } });
    await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_PLAN_SAVED", targetType: "SCHEDULE", targetId: planId, summary: `Edited planned session ${session.sequence}` });
  });
  return getPlan(actor, planId);
}

async function sessionDeletionTarget(db: Db, planId: string, sessionId: string): Promise<DeletionTarget> {
  const session = await db.plannedLectureSession.findFirst({ where: { id: sessionId, planId }, select: { sequence: true, plan: { select: { subject: { select: { code: true } } } } } });
  if (!session) throw AppError.notFound("Planned session not found");
  const [entries, lectures] = await Promise.all([
    db.timetableEntry.findMany({ where: { plannedSessionId: sessionId }, select: { id: true } }),
    db.lectureSession.count({ where: { plannedSessionId: sessionId } }),
  ]);
  return {
    type: "planned_session",
    id: sessionId,
    name: `${session.plan.subject.code} · session ${session.sequence}`,
    cascade: [{ resourceType: "timetable_entry", label: "Timetable draft entries", ids: entries.map((e) => e.id) }],
    blockers: [{ label: "Scheduled or recorded lectures", count: lectures }],
  };
}

export async function previewSessionRemoval(actor: Actor, planId: string, sessionId: string): Promise<DeletionPreview> {
  const row = await loadPlanRow(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  return buildDeletionPreview(await sessionDeletionTarget(prisma, planId, sessionId));
}

export async function removePlannedSession(actor: Actor, planId: string, sessionId: string, confirmation?: DeletionConfirmation): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await inDeletionTransaction(async (tx) => {
    await lockSchedule(tx);
    await lockRow(tx, "planned_lecture_session", sessionId);
    await assertFlatPlan(tx, planId);
    if ((await lecturedIds(tx, planId)).has(sessionId)) throw AppError.conflict("This session has a lecture history and cannot be removed");
    const target = await sessionDeletionTarget(tx, planId, sessionId);
    assertDeletionConfirmed(target, confirmation);
    const session = await tx.plannedLectureSession.findFirstOrThrow({ where: { id: sessionId, planId }, select: { sequence: true } });
    await tx.plannedLectureSession.delete({ where: { id: sessionId } });
    const rest = await tx.plannedLectureSession.findMany({ where: { planId }, orderBy: { sequence: "asc" }, select: { id: true } });
    await resequence(tx, rest.map((r) => r.id));
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_PLAN_SAVED",
      targetType: "SCHEDULE",
      targetId: planId,
      summary: `Removed planned session ${session.sequence}`,
      changes: target.cascade.some((g) => g.ids.length) ? cascadeAuditChanges(target) : undefined,
    });
  });
  return getPlan(actor, planId);
}

/** Reorders topics. Sessions that already have a lecture must keep their position. */
export async function reorderPlannedSessions(actor: Actor, planId: string, order: string[]): Promise<PlanDetail> {
  const row = await loadPlanRow(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", row.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.plannedLectureSession.findMany({ where: { planId }, orderBy: { sequence: "asc" }, select: { id: true } });
    if (order.length !== current.length || new Set(order).size !== order.length || !order.every((id) => current.some((c) => c.id === id))) {
      throw AppError.validation("The new order must list every planned session exactly once");
    }
    const used = await lecturedIds(tx, planId);
    if (current.some((c, i) => used.has(c.id) && order[i] !== c.id)) throw AppError.conflict("Sessions that already have a lecture cannot be moved");
    await resequence(tx, order);
    await recordAudit(tx, { actor: auditActor(actor), action: "SCHEDULE_PLAN_SAVED", targetType: "SCHEDULE", targetId: planId, summary: "Reordered planned sessions" });
  });
  return getPlan(actor, planId);
}
