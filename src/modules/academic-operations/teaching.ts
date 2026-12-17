import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { lectureLabel, reconcileDemand } from "@/modules/subjects/teaching-shared";
import type { PublishedTeachingTopic } from "@/modules/subjects/teaching-plans";
import {
  atRisk,
  moduleProgress,
  outOfOrderSubtopics,
  scheduleCompletion,
  syllabusCoverage,
  teachingPace,
  topicProgress,
  typeProgress,
  type LectureSubtopicOption,
  type SectionLectureView,
  type SectionTeachingView,
  type SectionTopicView,
  type SubtopicFact,
  type TeachingDashboardRow,
  type TopicFact,
} from "./teaching-calc";
import { insertPlannedSession, lockSchedule, userNames, type Db } from "./data";
import { assertStaffLecture } from "./lecture-detail";
import { assertStaffReport, scopedPlanWhere } from "./progress";
import type { SectionSubtopicInput, SectionSubtopicPatch, SectionTopicInput, SectionTopicPatch } from "./schemas";
import { programYear } from "@/modules/institution/shared";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, isFacultyOnly, isStudentOnly, studentPlacement } from "./scope";
import { isoDate, toDbDate, todayIso, type LectureFilter, type LectureView } from "./shared";

type Tx = Prisma.TransactionClient;
type LectureType = "THEORY" | "PRACTICAL";

const planHead = { subject: { select: { code: true, name: true, departmentId: true } }, section: { select: { name: true } }, version: { select: { version: true } } } satisfies Prisma.SubjectLecturePlanInclude;

async function loadPlanHead(db: Db, planId: string) {
  const plan = await db.subjectLecturePlan.findUnique({ where: { id: planId }, include: planHead });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  return plan;
}

async function authorizePlanView(actor: Actor, plan: { departmentId: string; sectionId: string; facultyId: string }): Promise<void> {
  await authorizeSchedule(actor, "VIEW", "schedule:read", { departmentId: plan.departmentId });
  if (isFacultyOnly(actor) && plan.facultyId !== actor.userId) throw AppError.forbidden();
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (placement.sectionId !== plan.sectionId) throw AppError.forbidden();
  }
}

// Snapshot --------------------------------------------------------------------------------------------

export interface SnapshotSource {
  topics: PublishedTeachingTopic[];
  /** Flat planned lectures of the published version in order (the engine's lecture demand). */
  lectures: { type: LectureType; topic: string; durationMinutes: number | null }[];
}

/**
 * Copies a published master plan into a section: one planned session per planned lecture (the rows the timetable
 * engine reads), plus snapshot topics and subtopics. Every subtopic is linked to its planned session by id.
 */
export async function createSnapshot(tx: Tx, planId: string, source: SnapshotSource): Promise<{ topics: number; subtopics: number; lectures: number }> {
  const numbers = [...new Set(source.topics.flatMap((t) => t.subtopics.map((s) => s.plannedLecture)))].sort((a, b) => a - b);
  if (numbers.length !== source.lectures.length) throw AppError.conflict("The published teaching plan and its lecture rows disagree. Republish the version.");
  const sessionIds = new Map<number, string>();
  for (const [i, number] of numbers.entries()) {
    const l = source.lectures[i];
    const row = await tx.plannedLectureSession.create({ data: { planId, sequence: i + 1, type: l.type, topic: l.topic, durationMinutes: l.durationMinutes } });
    sessionIds.set(number, row.id);
  }
  let subtopics = 0;
  for (const t of source.topics) {
    const topic = await tx.sectionPlanTopic.create({
      data: {
        planId,
        sourceTopicId: t.id,
        sequence: t.sequence,
        moduleTitle: t.moduleTitle,
        moduleSequence: t.moduleSequence,
        submoduleTitle: t.submoduleTitle,
        submoduleSequence: t.submoduleSequence,
        name: t.name,
        description: t.description,
        type: t.type,
        learningOutcomes: t.learningOutcomes,
        resources: t.resources,
      },
    });
    for (const s of t.subtopics) {
      await tx.sectionPlanSubtopic.create({
        data: {
          planId,
          topicId: topic.id,
          sourceSubtopicId: s.id,
          sequence: s.sequence,
          name: s.name,
          description: s.description,
          type: s.type,
          plannedSessionId: sessionIds.get(s.plannedLecture) ?? null,
          estimatedMinutes: s.estimatedMinutes,
          reference: s.reference,
          expectedSessions: s.expectedSessions,
        },
      });
      subtopics++;
    }
  }
  return { topics: source.topics.length, subtopics, lectures: source.lectures.length };
}

// Structure -------------------------------------------------------------------------------------------

const structureInclude = {
  teachingTopics: {
    orderBy: { sequence: "asc" },
    include: {
      subtopics: {
        orderBy: { sequence: "asc" },
        include: {
          progress: {
            where: { voidedAt: null },
            orderBy: { createdAt: "asc" },
            select: { id: true, isFinal: true, actualDate: true, completedById: true, plannedSessionId: true, lecture: { select: { plannedSessionId: true, date: true } } },
          },
        },
      },
    },
  },
  sessions: {
    orderBy: { sequence: "asc" },
    include: {
      lectures: { where: { kind: "BASELINE", status: { not: "CANCELLED" } }, select: { originalDate: true }, orderBy: { originalDate: "asc" }, take: 1 },
      _count: { select: { lectures: true } },
    },
  },
} satisfies Prisma.SubjectLecturePlanInclude;

type PlanStructure = Prisma.SubjectLecturePlanGetPayload<{ include: typeof structureInclude }>;

interface Built {
  topics: SectionTopicView[];
  lectures: SectionLectureView[];
  facts: SubtopicFact[];
  topicFacts: TopicFact[];
  /** Planned session id -> 1-based lecture number. */
  numbers: Map<string, number>;
  liveSessionIds: Set<string>;
  retired: Set<string>;
  doneBy: string[];
}

/**
 * Lecture numbers are positions among the planned lectures the plan still uses. A session with lectures but no
 * remaining subtopic is "retired": it keeps its history but is neither a lecture of the plan nor engine demand.
 */
function build(plan: Pick<PlanStructure, "teachingTopics" | "sessions">, names: Map<string, string>): Built {
  const liveSubtopics = plan.teachingTopics.filter((t) => !t.archivedAt).flatMap((t) => t.subtopics.filter((s) => !s.archivedAt));
  const used = new Set(liveSubtopics.flatMap((s) => (s.plannedSessionId ? [s.plannedSessionId] : [])));
  const retired = new Set(plan.sessions.filter((s) => !used.has(s.id) && s._count.lectures > 0).map((s) => s.id));
  const slots = plan.sessions.filter((s) => !retired.has(s.id));
  const numbers = new Map(slots.map((s, i) => [s.id, i + 1]));
  const dateOf = new Map(plan.sessions.map((s) => [s.id, s.lectures[0] ? isoDate(s.lectures[0].originalDate) : null]));
  const facts: SubtopicFact[] = [];
  const topicFacts: TopicFact[] = [];
  const doneBy: string[] = [];
  let order = 0;
  const topics: SectionTopicView[] = plan.teachingTopics.map((t) => {
    topicFacts.push({ id: t.id, sequence: t.sequence, name: t.name, type: t.type, moduleTitle: t.moduleTitle, archived: !!t.archivedAt });
    return {
      id: t.id,
      sequence: t.sequence,
      moduleTitle: t.moduleTitle,
      name: t.name,
      description: t.description,
      type: t.type,
      learningOutcomes: t.learningOutcomes,
      resources: t.resources,
      archived: !!t.archivedAt,
      sourceTopicId: t.sourceTopicId,
      subtopics: t.subtopics.map((s) => {
        const final = s.progress.find((p) => p.isFinal) ?? null;
        const partial = s.progress.filter((p) => !p.isFinal);
        const live = !t.archivedAt && !s.archivedAt;
        const different = final ? final.plannedSessionId !== final.lecture.plannedSessionId : false;
        if (live) {
          order++;
          facts.push({
            id: s.id,
            topicId: t.id,
            sequence: order,
            type: s.type,
            plannedLecture: s.plannedSessionId ? (numbers.get(s.plannedSessionId) ?? null) : null,
            plannedDate: s.plannedSessionId ? (dateOf.get(s.plannedSessionId) ?? null) : null,
            done: !!final,
            doneDate: final ? isoDate(final.actualDate) : null,
            partialSessions: partial.length,
            expectedSessions: s.expectedSessions,
            differentLecture: different,
          });
        }
        if (final) doneBy.push(final.completedById);
        return {
          id: s.id,
          sequence: s.sequence,
          name: s.name,
          description: s.description,
          type: s.type,
          plannedLectureId: s.plannedSessionId,
          plannedLecture: s.plannedSessionId ? (numbers.get(s.plannedSessionId) ?? null) : null,
          plannedDate: s.plannedSessionId ? (dateOf.get(s.plannedSessionId) ?? null) : null,
          estimatedMinutes: s.estimatedMinutes,
          reference: s.reference,
          expectedSessions: s.expectedSessions,
          archived: !!s.archivedAt,
          done: !!final,
          doneDate: final ? isoDate(final.actualDate) : null,
          doneBy: final ? (names.get(final.completedById) ?? null) : null,
          recordId: final?.id ?? null,
          partialSessions: partial.length,
          taughtInLectureDate: final && different ? isoDate(final.lecture.date) : null,
          differentLecture: different,
        };
      }),
    };
  });
  const lectures: SectionLectureView[] = slots.map((s) => {
    const subs = liveSubtopics.filter((x) => x.plannedSessionId === s.id);
    return { id: s.id, number: numbers.get(s.id) ?? 0, type: s.type, label: s.topic, plannedDate: dateOf.get(s.id) ?? null, subtopicIds: subs.map((x) => x.id) };
  });
  return { topics, lectures, facts, topicFacts, numbers, liveSessionIds: used, retired, doneBy };
}

// Reconciliation --------------------------------------------------------------------------------------

/** Planned lectures the subtopics need versus the planned sessions the engine will schedule, per type. */
export async function reconcilePlan(db: Db, planId: string) {
  const plan = await db.subjectLecturePlan.findUnique({ where: { id: planId }, include: structureInclude });
  if (!plan) throw AppError.notFound("Lecture plan not found");
  const structured = plan.teachingTopics.length > 0;
  const b = build(plan, new Map());
  const typeOf = new Map(plan.sessions.map((s) => [s.id, s.type]));
  const extra: string[] = [];
  for (const t of plan.teachingTopics.filter((x) => !x.archivedAt)) {
    for (const s of t.subtopics.filter((x) => !x.archivedAt)) {
      if (!s.plannedSessionId) extra.push(`"${s.name}" has no planned lecture`);
      else if (typeOf.get(s.plannedSessionId) !== s.type) extra.push(`"${s.name}" is a ${s.type.toLowerCase()} subtopic planned in a ${(typeOf.get(s.plannedSessionId) ?? "").toLowerCase()} lecture`);
    }
  }
  const count = (ids: Iterable<string>, type: LectureType) => [...ids].filter((id) => typeOf.get(id) === type).length;
  const demandIds = plan.sessions.filter((s) => !b.retired.has(s.id)).map((s) => s.id);
  const r = reconcileDemand({ theory: count(b.liveSessionIds, "THEORY"), practical: count(b.liveSessionIds, "PRACTICAL") }, { theory: count(demandIds, "THEORY"), practical: count(demandIds, "PRACTICAL") });
  const messages = [...r.messages, ...extra];
  return { ...r, ok: messages.length === 0, messages, structured };
}

/** Blocks timetable generation for plans whose teaching plan and lecture demand disagree. */
export async function assertPlansReconciled(db: Db, planIds: string[]): Promise<void> {
  const failures: string[] = [];
  for (const id of planIds) {
    const r = await reconcilePlan(db, id);
    if (r.structured && !r.ok) {
      const head = await loadPlanHead(db, id);
      failures.push(`${head.subject.code} · ${head.section.name}: ${r.messages.join("; ")}`);
    }
  }
  if (failures.length) throw AppError.conflict(`The teaching plan and the lecture requirements disagree. Fix them before generating: ${failures.join(" | ")}`);
}

export async function planIsStructured(db: Db, planId: string): Promise<boolean> {
  return (await db.sectionPlanTopic.count({ where: { planId } })) > 0;
}

/**
 * Adding, editing or removing flat sessions would desynchronise them from the subtopics, so structured plans change
 * lectures through subtopics. Reordering stays allowed: subtopics follow their session by id.
 */
export async function assertFlatPlan(db: Db, planId: string): Promise<void> {
  if (await planIsStructured(db, planId)) throw AppError.conflict("This plan follows a teaching plan. Change its subtopics and their planned lectures in the section teaching plan instead of editing sessions.");
}

// Reading ----------------------------------------------------------------------------------------------

export async function getSectionTeaching(actor: Actor, planId: string): Promise<SectionTeachingView> {
  const head = await loadPlanHead(prisma, planId);
  await authorizePlanView(actor, { departmentId: head.subject.departmentId, sectionId: head.sectionId, facultyId: head.facultyId });
  const plan = await prisma.subjectLecturePlan.findUniqueOrThrow({ where: { id: planId }, include: structureInclude });
  const ids = plan.teachingTopics.flatMap((t) => t.subtopics.flatMap((s) => s.progress.map((p) => p.completedById)));
  const b = build(plan, await userNames(prisma, ids));
  const reconciliation = await reconcilePlan(prisma, planId);
  const live = b.topics.filter((t) => !t.archived);
  return {
    planId,
    versionId: head.versionId,
    sourceVersion: head.version?.version ?? null,
    structured: plan.teachingTopics.length > 0,
    topics: b.topics,
    lectures: b.lectures,
    totals: {
      modules: new Set(live.map((t) => t.moduleTitle ?? "")).size,
      topics: live.length,
      subtopics: b.facts.length,
      lectures: b.lectures.length,
      completed: b.facts.filter((f) => f.done).length,
    },
    reconciliation: { ok: reconciliation.ok, messages: reconciliation.messages, plan: reconciliation.plan, demand: reconciliation.demand },
  };
}

// Customization ---------------------------------------------------------------------------------------

async function authorizeCustomize(actor: Actor, planId: string) {
  const head = await loadPlanHead(prisma, planId);
  await authorizeDepartmentWrite(actor, "EDIT", head.subject.departmentId);
  return head;
}

async function audit(tx: Tx, actor: Actor, planId: string, head: { subject: { code: string }; section: { name: string } }, summary: string, changes: Record<string, unknown>) {
  await recordAudit(tx, { actor: auditActor(actor), action: "TEACHING_PLAN_SECTION_CUSTOMIZED", targetType: "SCHEDULE", targetId: planId, targetLabel: `${head.subject.code} · ${head.section.name}`, summary, changes });
}

/**
 * Keeps the planned sessions the engine reads in step with the subtopics: relabels each session from its subtopics,
 * deletes sessions nothing refers to any more (no subtopic, lecture or progress), and renumbers the rest.
 */
async function syncSessions(tx: Tx, planId: string): Promise<void> {
  const sessions = await tx.plannedLectureSession.findMany({
    where: { planId },
    orderBy: { sequence: "asc" },
    include: {
      subtopics: { where: { archivedAt: null, topic: { archivedAt: null } }, include: { topic: { select: { sequence: true, name: true } } } },
      _count: { select: { lectures: true, progress: true } },
    },
  });
  const keep: string[] = [];
  for (const s of sessions) {
    if (!s.subtopics.length) {
      if (s._count.lectures === 0 && s._count.progress === 0) await tx.plannedLectureSession.delete({ where: { id: s.id } });
      else keep.push(s.id);
      continue;
    }
    const ordered = [...s.subtopics].sort((a, b) => a.topic.sequence - b.topic.sequence || a.sequence - b.sequence);
    const label = lectureLabel(ordered.map((x) => ({ topic: x.topic.name, subtopic: x.name })));
    const minutes = ordered.every((x) => x.estimatedMinutes !== null) ? ordered.reduce((n, x) => n + (x.estimatedMinutes ?? 0), 0) : null;
    if (label !== s.topic || minutes !== s.durationMinutes) await tx.plannedLectureSession.update({ where: { id: s.id }, data: { topic: label, durationMinutes: minutes } });
    keep.push(s.id);
  }
  for (const [i, id] of keep.entries()) await tx.plannedLectureSession.update({ where: { id }, data: { sequence: i + 1 } });
}

/** Resolves a lecture number to its planned session, creating the next lecture when the number is one past the end. */
async function resolveLecture(tx: Tx, planId: string, number: number, type: LectureType): Promise<string> {
  const plan = await tx.subjectLecturePlan.findUniqueOrThrow({ where: { id: planId }, include: structureInclude });
  const b = build(plan, new Map());
  const slots = plan.sessions.filter((s) => !b.retired.has(s.id));
  if (number <= slots.length) {
    const slot = slots[number - 1];
    if (slot.type !== type) throw AppError.validation(`Lecture ${number} is a ${slot.type.toLowerCase()} lecture; a ${type.toLowerCase()} subtopic cannot be planned in it`);
    return slot.id;
  }
  if (number > slots.length + 1) throw AppError.validation(`Lecture numbers must be consecutive: the next new lecture is ${slots.length + 1}`);
  const last = await tx.plannedLectureSession.aggregate({ where: { planId }, _max: { sequence: true } });
  const row = await tx.plannedLectureSession.create({ data: { planId, sequence: (last._max.sequence ?? 0) + 1, type, topic: "Lecture" } });
  return row.id;
}

async function requireStructured(tx: Tx, planId: string) {
  if (!(await planIsStructured(tx, planId))) throw AppError.conflict("This plan was not created from a teaching plan");
}

/** Adds an (initially empty) topic to a section plan. Callers hold the schedule lock and have checked authorization. */
async function createTopicTx(tx: Tx, planId: string, input: { name: string; moduleTitle?: string; description?: string; type: LectureType; learningOutcomes?: string; resources?: string }) {
  const existing = await tx.sectionPlanTopic.findMany({ where: { planId, archivedAt: null }, select: { sequence: true, moduleTitle: true, moduleSequence: true, name: true } });
  const mod = input.moduleTitle ?? null;
  if (existing.some((t) => t.name.toLowerCase() === input.name.toLowerCase() && (t.moduleTitle ?? "") === (mod ?? ""))) throw AppError.conflict("A topic with this name already exists in that module");
  const sameModule = existing.find((t) => t.moduleTitle === mod);
  return tx.sectionPlanTopic.create({
    data: {
      planId,
      sequence: Math.max(0, ...existing.map((t) => t.sequence)) + 1,
      moduleTitle: mod,
      moduleSequence: mod ? (sameModule?.moduleSequence ?? Math.max(0, ...existing.map((t) => t.moduleSequence ?? 0)) + 1) : null,
      name: input.name,
      description: input.description ?? null,
      type: input.type,
      learningOutcomes: input.learningOutcomes ?? null,
      resources: input.resources ?? null,
    },
  });
}

/** Adds a subtopic to a topic and links it to a planned lecture. Callers hold the schedule lock; sessions are re-synced by the caller. */
async function createSubtopicTx(tx: Tx, planId: string, topic: { id: string; type: LectureType }, input: { name: string; description?: string; type?: LectureType; estimatedMinutes?: number; reference?: string; expectedSessions?: number }, plannedSessionId: string) {
  const siblings = await tx.sectionPlanSubtopic.findMany({ where: { topicId: topic.id }, select: { sequence: true, name: true, archivedAt: true } });
  if (siblings.some((s) => !s.archivedAt && s.name.toLowerCase() === input.name.toLowerCase())) throw AppError.conflict("This topic already has a subtopic with that name");
  return tx.sectionPlanSubtopic.create({
    data: {
      planId,
      topicId: topic.id,
      sequence: Math.max(0, ...siblings.map((s) => s.sequence)) + 1,
      name: input.name,
      description: input.description ?? null,
      type: input.type ?? topic.type,
      plannedSessionId,
      estimatedMinutes: input.estimatedMinutes ?? null,
      reference: input.reference ?? null,
      expectedSessions: input.expectedSessions ?? 1,
    },
  });
}

export interface RequiredLectureStructure {
  /** An existing topic of the section plan, or a new one to create. */
  topicId?: string;
  newTopic?: { name: string; moduleTitle?: string };
  subtopic: { name: string; description?: string; estimatedMinutes?: number; expectedSessions?: number; reference?: string };
}

/**
 * Adds one required lecture to a plan's demand inside the caller's transaction, at a 1-based position. A flat plan gets a
 * planned session; a structured plan gets the subtopic the lecture covers (and a topic when new), and its planned session
 * is derived like every other. Callers hold the schedule lock and have authorized the change.
 */
export async function addRequiredLectureTx(
  tx: Tx,
  planId: string,
  input: { type: LectureType; topic?: string; durationMinutes?: number; position: number; structure?: RequiredLectureStructure },
): Promise<{ plannedSessionId: string; structured: boolean }> {
  if (!(await planIsStructured(tx, planId))) {
    if (!input.topic) throw AppError.validation("Enter the topic of the new lecture");
    return { plannedSessionId: await insertPlannedSession(tx, planId, { type: input.type, topic: input.topic, durationMinutes: input.durationMinutes }, input.position), structured: false };
  }
  const structure = input.structure;
  if (!structure) throw AppError.validation("This plan follows a teaching plan. Choose the topic and enter the subtopic the new lecture covers.");
  let topic: { id: string; type: LectureType };
  if (structure.topicId) {
    const found = await tx.sectionPlanTopic.findFirst({ where: { id: structure.topicId, planId } });
    if (!found) throw AppError.notFound("Topic not found");
    if (found.archivedAt) throw AppError.conflict("An archived topic cannot be used");
    topic = found;
  } else if (structure.newTopic) {
    topic = await createTopicTx(tx, planId, { name: structure.newTopic.name, moduleTitle: structure.newTopic.moduleTitle, type: input.type });
  } else {
    throw AppError.validation("Choose an existing topic or enter a new one");
  }
  const plannedSessionId = await insertPlannedSession(tx, planId, { type: input.type, topic: "Lecture" }, input.position);
  await createSubtopicTx(tx, planId, topic, { ...structure.subtopic, type: input.type }, plannedSessionId);
  await syncSessions(tx, planId);
  return { plannedSessionId, structured: true };
}

/** Adds an (initially empty) topic to one section's plan only. The master plan and other sections are untouched. */
export async function addSectionTopic(actor: Actor, planId: string, input: SectionTopicInput): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    await requireStructured(tx, planId);
    const topic = await createTopicTx(tx, planId, input);
    await audit(tx, actor, planId, head, `Added topic "${input.name}" to the section teaching plan`, { topicId: topic.id, type: input.type });
  });
  return getSectionTeaching(actor, planId);
}

export async function updateSectionTopic(actor: Actor, planId: string, topicId: string, patch: SectionTopicPatch): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const topic = await tx.sectionPlanTopic.findFirst({ where: { id: topicId, planId } });
    if (!topic) throw AppError.notFound("Topic not found");
    if (topic.archivedAt) throw AppError.conflict("An archived topic cannot be changed");
    const changes: Record<string, unknown> = {};
    const data: Prisma.SectionPlanTopicUpdateInput = {};
    for (const key of ["name", "description", "learningOutcomes", "resources"] as const) {
      if (patch[key] !== undefined && patch[key] !== topic[key]) {
        data[key] = patch[key] ?? null;
        changes[key] = { from: topic[key], to: patch[key] ?? null };
      }
    }
    if (!Object.keys(changes).length) return;
    await tx.sectionPlanTopic.update({ where: { id: topicId }, data });
    await syncSessions(tx, planId);
    await audit(tx, actor, planId, head, `Changed topic "${topic.name}" in the section teaching plan`, { topicId, ...changes });
  });
  return getSectionTeaching(actor, planId);
}

/** Removes a topic and its subtopics. Anything with progress is archived instead of deleted, so history stays traceable. */
export async function removeSectionTopic(actor: Actor, planId: string, topicId: string): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const topic = await tx.sectionPlanTopic.findFirst({ where: { id: topicId, planId } });
    if (!topic) throw AppError.notFound("Topic not found");
    if (topic.archivedAt) throw AppError.conflict("The topic is already archived");
    const subtopics = await tx.sectionPlanSubtopic.findMany({ where: { topicId }, select: { id: true, _count: { select: { progress: true } } } });
    const progress = await tx.teachingProgressRecord.count({ where: { topicId } });
    if (progress === 0) {
      await tx.sectionPlanTopic.delete({ where: { id: topicId } });
    } else {
      const withHistory = subtopics.filter((s) => s._count.progress > 0).map((s) => s.id);
      await tx.sectionPlanSubtopic.deleteMany({ where: { topicId, id: { notIn: withHistory } } });
      await tx.sectionPlanSubtopic.updateMany({ where: { topicId }, data: { archivedAt: new Date() } });
      await tx.sectionPlanTopic.update({ where: { id: topicId }, data: { archivedAt: new Date() } });
    }
    await syncSessions(tx, planId);
    await audit(tx, actor, planId, head, `${progress ? "Archived" : "Removed"} topic "${topic.name}" from the section teaching plan`, { topicId, subtopics: subtopics.length, progressRecords: progress });
  });
  return getSectionTeaching(actor, planId);
}

export async function addSectionSubtopic(actor: Actor, planId: string, topicId: string, input: SectionSubtopicInput): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const topic = await tx.sectionPlanTopic.findFirst({ where: { id: topicId, planId } });
    if (!topic) throw AppError.notFound("Topic not found");
    if (topic.archivedAt) throw AppError.conflict("An archived topic cannot be changed");
    const type = input.type ?? topic.type;
    const sessionId = await resolveLecture(tx, planId, input.plannedLecture, type);
    const sub = await createSubtopicTx(tx, planId, topic, input, sessionId);
    await syncSessions(tx, planId);
    await audit(tx, actor, planId, head, `Added subtopic "${input.name}" to "${topic.name}" in the section teaching plan`, { subtopicId: sub.id, plannedLecture: input.plannedLecture, plannedSessionId: sessionId, type });
  });
  return getSectionTeaching(actor, planId);
}

/** Edits a subtopic. Moving it to another lecture is blocked once it has been taught (even partly): history is never rewritten. */
export async function updateSectionSubtopic(actor: Actor, planId: string, subtopicId: string, patch: SectionSubtopicPatch): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const sub = await tx.sectionPlanSubtopic.findFirst({ where: { id: subtopicId, planId }, include: { topic: { select: { archivedAt: true, name: true } }, _count: { select: { progress: true } } } });
    if (!sub) throw AppError.notFound("Subtopic not found");
    if (sub.archivedAt || sub.topic.archivedAt) throw AppError.conflict("An archived subtopic cannot be changed");
    const changes: Record<string, unknown> = {};
    const data: Prisma.SectionPlanSubtopicUncheckedUpdateInput = {};
    for (const key of ["name", "description", "reference", "estimatedMinutes"] as const) {
      if (patch[key] !== undefined && patch[key] !== sub[key]) {
        data[key] = patch[key] ?? null;
        changes[key] = { from: sub[key], to: patch[key] ?? null };
      }
    }
    if (patch.expectedSessions !== undefined && patch.expectedSessions !== sub.expectedSessions) {
      const partial = await tx.teachingProgressRecord.count({ where: { subtopicId, voidedAt: null, isFinal: false } });
      if (patch.expectedSessions <= 1 && partial > 0) throw AppError.conflict("This subtopic already has partial progress recorded; void it before making it a single-session subtopic");
      data.expectedSessions = patch.expectedSessions;
      changes.expectedSessions = { from: sub.expectedSessions, to: patch.expectedSessions };
    }
    if (patch.name !== undefined && patch.name.toLowerCase() !== sub.name.toLowerCase()) {
      const clash = await tx.sectionPlanSubtopic.count({ where: { topicId: sub.topicId, archivedAt: null, id: { not: subtopicId }, name: { equals: patch.name, mode: "insensitive" } } });
      if (clash) throw AppError.conflict("This topic already has a subtopic with that name");
    }
    if (patch.plannedLecture !== undefined) {
      const slots = await tx.subjectLecturePlan.findUniqueOrThrow({ where: { id: planId }, include: structureInclude });
      const current = build(slots, new Map()).numbers.get(sub.plannedSessionId ?? "") ?? null;
      if (current !== patch.plannedLecture) {
        if (sub._count.progress > 0) throw AppError.conflict("This subtopic has teaching progress and cannot be moved to another planned lecture. Void the record first if it was recorded by mistake.");
        data.plannedSessionId = await resolveLecture(tx, planId, patch.plannedLecture, sub.type);
        changes.plannedLecture = { from: current, to: patch.plannedLecture };
      }
    }
    if (!Object.keys(changes).length) return;
    await tx.sectionPlanSubtopic.update({ where: { id: subtopicId }, data });
    await syncSessions(tx, planId);
    await audit(tx, actor, planId, head, `Changed subtopic "${sub.name}" in the section teaching plan`, { subtopicId, ...changes });
  });
  return getSectionTeaching(actor, planId);
}

/** Removes a subtopic; one with progress is archived so the record of what was taught stays intact. */
export async function removeSectionSubtopic(actor: Actor, planId: string, subtopicId: string): Promise<SectionTeachingView> {
  const head = await authorizeCustomize(actor, planId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const sub = await tx.sectionPlanSubtopic.findFirst({ where: { id: subtopicId, planId }, include: { _count: { select: { progress: true } } } });
    if (!sub) throw AppError.notFound("Subtopic not found");
    if (sub.archivedAt) throw AppError.conflict("The subtopic is already archived");
    const done = await tx.teachingProgressRecord.count({ where: { subtopicId, voidedAt: null } });
    if (done > 0) throw AppError.conflict("This subtopic has been taught. Void its progress record first if that was a mistake.");
    if (sub._count.progress > 0) await tx.sectionPlanSubtopic.update({ where: { id: subtopicId }, data: { archivedAt: new Date() } });
    else await tx.sectionPlanSubtopic.delete({ where: { id: subtopicId } });
    await syncSessions(tx, planId);
    await audit(tx, actor, planId, head, `${sub._count.progress ? "Archived" : "Removed"} subtopic "${sub.name}" from the section teaching plan`, { subtopicId, progressRecords: sub._count.progress });
  });
  return getSectionTeaching(actor, planId);
}

// Faculty completion ----------------------------------------------------------------------------------

/** The subtopics a class could record. Visibility is checked here (staff only; faculty-only users their own classes), so no caller can skip it. */
export async function getLectureSubtopicOptions(actor: Actor, lectureId: string): Promise<LectureSubtopicOption | null> {
  const lecture = await assertStaffLecture(actor, lectureId);
  if (!lecture.planId) return null;
  const plan = await prisma.subjectLecturePlan.findUnique({ where: { id: lecture.planId }, include: structureInclude });
  if (!plan || !plan.teachingTopics.length) return null;
  const b = build(plan, new Map());
  const info = new Map(b.facts.map((f) => [f.id, f]));
  const topics = b.topics
    .filter((t) => !t.archived)
    .map((t) => ({
      id: t.id,
      name: t.name,
      moduleTitle: t.moduleTitle,
      subtopics: t.subtopics
        .filter((s) => !s.archived && s.type === lecture.type)
        .map((s) => ({ id: s.id, name: s.name, plannedLecture: s.plannedLecture, done: s.done, partialSessions: info.get(s.id)?.partialSessions ?? 0, expectedSessions: s.expectedSessions })),
    }))
    .filter((t) => t.subtopics.length);
  const planned = lecture.plannedSessionId ? b.lectures.find((l) => l.id === lecture.plannedSessionId) : undefined;
  const doneIds = new Set(b.facts.filter((f) => f.done).map((f) => f.id));
  return {
    lectureType: lecture.type,
    plannedLecture: planned?.number ?? null,
    plannedSubtopicIds: (planned?.subtopicIds ?? []).filter((id) => !doneIds.has(id)),
    topics,
  };
}

export interface ProgressInput {
  taughtSubtopics?: { id: string; complete?: boolean }[];
  noSyllabusTopic?: boolean;
  actualDate: string;
  note?: string;
}

/**
 * Records the subtopics a delivered lecture actually covered. Nothing is inferred from the plan: the faculty member
 * selects each subtopic, in any order and from any lecture. Runs inside the completion transaction (schedule lock held);
 * the partial unique index backs it up, so a subtopic is never completed twice whoever tries and in whatever order.
 * Returns the subtopic names for the lecture's `actualTopic`.
 */
export async function recordTeachingProgress(
  tx: Tx,
  actor: Actor,
  lecture: Pick<LectureView, "id" | "planId" | "plannedSessionId" | "type" | "facultyId" | "subjectCode" | "sectionName">,
  input: ProgressInput,
): Promise<{ topics: string[]; recorded: number }> {
  if (!lecture.planId || !(await planIsStructured(tx, lecture.planId))) return { topics: [], recorded: 0 };
  const selected = input.taughtSubtopics ?? [];
  if (input.noSyllabusTopic) {
    if (selected.length) throw AppError.validation("Choose either the subtopics taught or that no syllabus subtopic was taught");
    return { topics: [], recorded: 0 };
  }
  if (!selected.length) {
    if (lecture.facultyId === actor.userId) throw AppError.validation("Select the subtopics taught, or confirm that no syllabus subtopic was taught");
    return { topics: [], recorded: 0 };
  }
  if (lecture.facultyId !== actor.userId) throw AppError.forbidden("Only the faculty member who teaches this lecture can record the subtopics taught");
  const ids = [...new Set(selected.map((s) => s.id))];
  if (ids.length !== selected.length) throw AppError.validation("A subtopic can only be listed once");
  const rows = await tx.sectionPlanSubtopic.findMany({
    where: { id: { in: ids }, planId: lecture.planId },
    include: { topic: { select: { archivedAt: true } }, progress: { where: { voidedAt: null }, select: { isFinal: true, lectureId: true } } },
  });
  if (rows.length !== ids.length) throw AppError.validation("Select subtopics of this section's teaching plan");
  const names: string[] = [];
  const recorded: { subtopicId: string; plannedSessionId: string; final: boolean }[] = [];
  for (const sub of rows) {
    const final = selected.find((s) => s.id === sub.id)?.complete !== false;
    if (sub.archivedAt || sub.topic.archivedAt) throw AppError.validation(`"${sub.name}" has been archived`);
    if (sub.type !== lecture.type) throw AppError.validation(`"${sub.name}" is a ${sub.type.toLowerCase()} subtopic and cannot be recorded against a ${lecture.type.toLowerCase()} lecture`);
    if (!sub.plannedSessionId) throw AppError.validation(`"${sub.name}" has no planned lecture`);
    if (sub.progress.some((p) => p.isFinal)) throw AppError.conflict(`"${sub.name}" has already been recorded as taught`);
    if (sub.progress.some((p) => p.lectureId === lecture.id)) throw AppError.conflict(`"${sub.name}" has already been recorded for this lecture`);
    if (!final && sub.expectedSessions <= 1) throw AppError.validation(`"${sub.name}" is covered in a single session; mark it completed`);
    try {
      await tx.teachingProgressRecord.create({
        data: { planId: lecture.planId, subtopicId: sub.id, topicId: sub.topicId, plannedSessionId: sub.plannedSessionId, lectureId: lecture.id, isFinal: final, actualDate: toDbDate(input.actualDate), note: input.note ?? null, completedById: actor.userId },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict(`"${sub.name}" has already been recorded as taught`);
      throw err;
    }
    recorded.push({ subtopicId: sub.id, plannedSessionId: sub.plannedSessionId, final });
    names.push(final ? sub.name : `${sub.name} (partly)`);
  }
  await recordAudit(tx, {
    actor: auditActor(actor),
    action: "TEACHING_PROGRESS_RECORDED",
    targetType: "SCHEDULE",
    targetId: lecture.id,
    targetLabel: `${lecture.subjectCode} · ${lecture.sectionName}`,
    summary: `Recorded ${recorded.length} subtopic(s) taught: ${names.join("; ")}`,
    changes: { lectureId: lecture.id, lecturePlannedSessionId: lecture.plannedSessionId, subtopics: recorded, actualDate: input.actualDate },
  });
  return { topics: names, recorded: recorded.length };
}

/** Explicit, permission-controlled correction: voids a record (never edits it) so the subtopic can be recorded again. */
export async function voidProgressRecord(actor: Actor, recordId: string, reason: string): Promise<SectionTeachingView> {
  const record = await prisma.teachingProgressRecord.findUnique({ where: { id: recordId }, include: { plan: { include: planHead }, subtopic: { select: { name: true } } } });
  if (!record) throw AppError.notFound("Progress record not found");
  await authorizeDepartmentWrite(actor, "EDIT", record.plan.subject.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const claimed = await tx.teachingProgressRecord.updateMany({ where: { id: recordId, voidedAt: null }, data: { voidedAt: new Date(), voidedById: actor.userId, voidReason: reason } });
    if (claimed.count === 0) throw AppError.conflict("This record has already been voided");
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "TEACHING_PROGRESS_CORRECTED",
      targetType: "SCHEDULE",
      targetId: record.planId,
      targetLabel: `${record.plan.subject.code} · ${record.plan.section.name}`,
      summary: `Voided the progress record for "${record.subtopic.name}"`,
      changes: { recordId, lectureId: record.lectureId, subtopicId: record.subtopicId, plannedSessionId: record.plannedSessionId, isFinal: record.isFinal, originallyRecordedBy: record.completedById, originalDate: isoDate(record.actualDate), reason },
    });
  });
  return getSectionTeaching(actor, record.planId);
}

// Dashboard --------------------------------------------------------------------------------------------

export interface TeachingDashboard {
  rows: TeachingDashboardRow[];
  summary: { plans: number; subtopics: number; completed: number; coveragePercent: number | null; atRisk: number };
  /** Plans in scope that follow a flat session list and therefore have no syllabus structure to report on. */
  unstructuredPlans: number;
}

export async function getTeachingDashboard(actor: Actor, filter: LectureFilter): Promise<TeachingDashboard> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  assertStaffReport(actor);
  const where = await scopedPlanWhere(actor, filter);
  if (!where) return { rows: [], summary: { plans: 0, subtopics: 0, completed: 0, coveragePercent: null, atRisk: 0 }, unstructuredPlans: 0 };
  const plans = await prisma.subjectLecturePlan.findMany({
    where,
    orderBy: [{ subject: { code: "asc" } }, { section: { name: "asc" } }],
    include: { ...structureInclude, subject: { select: { code: true, name: true, departmentId: true } }, section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } }, lectures: { select: { status: true, kind: true } } },
  });
  const names = await userNames(prisma, [...plans.map((p) => p.facultyId), ...plans.flatMap((p) => p.teachingTopics.flatMap((t) => t.subtopics.flatMap((s) => s.progress.map((r) => r.completedById))))]);
  const today = todayIso();
  const rows: TeachingDashboardRow[] = [];
  let unstructured = 0;
  for (const plan of plans) {
    if (!plan.teachingTopics.length) {
      unstructured++;
      continue;
    }
    const b = build(plan, names);
    const coverage = syllabusCoverage(b.facts);
    const pace = teachingPace(b.facts, today);
    const topics = topicProgress(b.topicFacts, b.facts);
    const modules = moduleProgress(topics);
    const activity = new Map<string, { subtopics: number; lastDate: string | null }>();
    for (const t of plan.teachingTopics) {
      for (const s of t.subtopics) {
        for (const r of s.progress.filter((p) => p.isFinal)) {
          const a = activity.get(r.completedById) ?? { subtopics: 0, lastDate: null };
          a.subtopics++;
          const d = isoDate(r.actualDate);
          if (!a.lastDate || d > a.lastDate) a.lastDate = d;
          activity.set(r.completedById, a);
        }
      }
    }
    const live = topics.filter((t) => !t.archived && t.total > 0);
    rows.push({
      planId: plan.id,
      subjectId: plan.subjectId,
      subjectCode: plan.subject.code,
      subjectName: plan.subject.name,
      departmentId: plan.subject.departmentId,
      sectionId: plan.sectionId,
      sectionName: plan.section.name,
      programLabel: programYear(plan.section.program.code, plan.section.admissionYear),
      academicYear: plan.academicYear,
      semester: plan.semester,
      facultyId: plan.facultyId,
      facultyName: names.get(plan.facultyId) ?? "—",
      counts: { modules: modules.length, topics: live.length, subtopics: b.facts.length },
      coverage,
      schedule: scheduleCompletion(plan.lectures.map((l) => ({ status: l.status, kind: l.kind }))),
      pace,
      completedTopics: live.filter((t) => t.complete).length,
      completedModules: modules.filter((m) => m.complete).length,
      outOfOrder: outOfOrderSubtopics(b.facts).length,
      differentLecture: b.facts.filter((f) => f.done && f.differentLecture).length,
      types: typeProgress(b.facts),
      modules,
      topics,
      atRisk: atRisk(pace, coverage.percent),
      // Per-faculty activity is staff information: students see none and faculty only their own.
      facultyActivity: isStudentOnly(actor) ? [] : [...activity].filter(([facultyId]) => !isFacultyOnly(actor) || facultyId === actor.userId).map(([facultyId, a]) => ({ facultyId, facultyName: names.get(facultyId) ?? "—", ...a })),
    });
  }
  const subtopics = rows.reduce((n, r) => n + r.coverage.total, 0);
  const completed = rows.reduce((n, r) => n + r.coverage.completed, 0);
  return { rows, summary: { plans: rows.length, subtopics, completed, coveragePercent: subtopics ? Math.round((completed / subtopics) * 1000) / 10 : null, atRisk: rows.filter((r) => r.atRisk.length).length }, unstructuredPlans: unstructured };
}

// Plan-level syllabus detail ------------------------------------------------------------------------------

export interface ProgressRecordView {
  id: string;
  subtopicId: string;
  subtopic: string;
  topic: string;
  /** Final record: the subtopic is complete. Otherwise one session of a multi-session subtopic. */
  isFinal: boolean;
  actualDate: string;
  /** The delivered lecture the subtopic was taught in. */
  lectureId: string;
  lectureDate: string;
  lectureKind: "BASELINE" | "EXTRA";
  completedBy: string;
  note: string | null;
  voided: { at: string; by: string; reason: string | null } | null;
}

export interface SyllabusDetail {
  teaching: SectionTeachingView;
  /** Every record of the plan, newest first, including voided ones (with who voided them and why). */
  records: ProgressRecordView[];
}

/**
 * One section's syllabus in full: topics and subtopics with their state (including sessions of a multi-session subtopic)
 * and the completion records behind them. The topics come from `getSectionTeaching` and the records are the same
 * `TeachingProgressRecord` rows the class drawer and completion read and write, so there is one source of truth.
 */
export async function getSyllabusDetail(actor: Actor, planId: string): Promise<SyllabusDetail> {
  assertStaffReport(actor);
  const teaching = await getSectionTeaching(actor, planId);
  const rows = await prisma.teachingProgressRecord.findMany({
    where: { planId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true, subtopicId: true, isFinal: true, actualDate: true, lectureId: true, note: true, completedById: true, voidedAt: true, voidedById: true, voidReason: true,
      subtopic: { select: { name: true } },
      topic: { select: { name: true } },
      lecture: { select: { date: true, kind: true } },
    },
  });
  const names = await userNames(prisma, rows.flatMap((r) => [r.completedById, r.voidedById]));
  return {
    teaching,
    records: rows.map((r) => ({
      id: r.id,
      subtopicId: r.subtopicId,
      subtopic: r.subtopic.name,
      topic: r.topic.name,
      isFinal: r.isFinal,
      actualDate: isoDate(r.actualDate),
      lectureId: r.lectureId,
      lectureDate: isoDate(r.lecture.date),
      lectureKind: r.lecture.kind,
      completedBy: names.get(r.completedById) ?? "—",
      note: r.note,
      voided: r.voidedAt ? { at: r.voidedAt.toISOString(), by: r.voidedById ? (names.get(r.voidedById) ?? "—") : "—", reason: r.voidReason } : null,
    })),
  };
}
