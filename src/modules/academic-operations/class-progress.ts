import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { lockSchedule } from "./data";
import { assertStaffLecture } from "./lecture-detail";
import { auditActor, authorizeSchedule } from "./scope";
import type { ClassProgressInput } from "./schemas";
import { isoDate, toDbDate, todayIso, type LectureView } from "./shared";

/** How one syllabus subtopic stands relative to this class. Planned and actual are separate facts. */
export type SubtopicStanding = "COMPLETED_HERE" | "PARTIAL_HERE" | "DONE_EARLIER" | "PARTIAL_EARLIER" | "NOT_COVERED";
export type TopicStanding = "COMPLETED" | "PARTIAL" | "NOT_STARTED";

export interface ClassProgressSubtopic {
  id: string;
  name: string;
  /** Planned for this class's slot in the syllabus (a hint; never a limit). */
  plannedHere: boolean;
  expectedSessions: number;
  standing: SubtopicStanding;
  /** When it was finished in another class. */
  doneDate: string | null;
}

export interface ClassProgressTopic {
  id: string;
  name: string;
  moduleTitle: string | null;
  /** Derived from the subtopics, never stored. */
  standing: TopicStanding;
  completed: number;
  total: number;
  plannedHere: boolean;
  subtopics: ClassProgressSubtopic[];
}

export interface ClassProgressView {
  lectureId: string;
  subjectName: string;
  sectionName: string;
  date: string;
  /** False when the class is cancelled/not held or belongs to another teacher. */
  canEdit: boolean;
  lockedReason: string | null;
  hasSyllabus: boolean;
  recorded: boolean;
  actualDate: string;
  note: string | null;
  topics: ClassProgressTopic[];
  extras: { id: string; topicName: string; subtopicName: string | null }[];
  history: { at: Date; by: string; summary: string }[];
}

const planInclude = {
  teachingTopics: {
    orderBy: { sequence: "asc" },
    include: {
      subtopics: {
        orderBy: { sequence: "asc" },
        include: { progress: { where: { voidedAt: null }, select: { id: true, lectureId: true, isFinal: true, actualDate: true } } },
      },
    },
  },
} satisfies Prisma.SubjectLecturePlanInclude;

/** Reads are open to staff who can see the class; only its own teacher may write (checked in `assertCanRecord`). */
export async function getClassProgress(actor: Actor, lectureId: string): Promise<ClassProgressView> {
  const lecture = await assertStaffLecture(actor, lectureId);
  const [plan, saved, audits] = await Promise.all([
    lecture.planId ? prisma.subjectLecturePlan.findUnique({ where: { id: lecture.planId }, include: planInclude }) : null,
    prisma.classProgress.findUnique({ where: { lectureId }, include: { extras: { where: { voidedAt: null }, orderBy: { createdAt: "asc" } } } }),
    prisma.auditLog.findMany({ where: { action: "CLASS_PROGRESS_SAVED", targetType: "SCHEDULE", targetId: lectureId }, orderBy: { createdAt: "desc" }, take: 10, select: { createdAt: true, actorLabel: true, summary: true } }),
  ]);
  const lockedReason = recordingBlock(actor, lecture);
  const topics: ClassProgressTopic[] = (plan?.teachingTopics ?? [])
    .filter((t) => !t.archivedAt || t.subtopics.some((s) => s.progress.some((p) => p.lectureId === lectureId)))
    .map((t): ClassProgressTopic => {
      const subtopics = t.subtopics
        .filter((s) => !s.archivedAt || s.progress.some((p) => p.lectureId === lectureId))
        .map((s): ClassProgressSubtopic => {
          const here = s.progress.find((p) => p.lectureId === lectureId);
          const final = s.progress.find((p) => p.isFinal && p.lectureId !== lectureId);
          const standing: SubtopicStanding = here ? (here.isFinal ? "COMPLETED_HERE" : "PARTIAL_HERE") : final ? "DONE_EARLIER" : s.progress.length ? "PARTIAL_EARLIER" : "NOT_COVERED";
          return {
            id: s.id,
            name: s.name,
            plannedHere: !!lecture.plannedSessionId && s.plannedSessionId === lecture.plannedSessionId,
            expectedSessions: s.expectedSessions,
            standing,
            doneDate: final ? isoDate(final.actualDate) : null,
          };
        });
      const completed = subtopics.filter((s) => s.standing === "COMPLETED_HERE" || s.standing === "DONE_EARLIER").length;
      const started = subtopics.some((s) => s.standing !== "NOT_COVERED");
      return {
        id: t.id,
        name: t.name,
        moduleTitle: t.moduleTitle,
        standing: subtopics.length > 0 && completed === subtopics.length ? "COMPLETED" : started ? "PARTIAL" : "NOT_STARTED",
        completed,
        total: subtopics.length,
        plannedHere: subtopics.some((s) => s.plannedHere),
        subtopics,
      };
    })
    .filter((t) => t.subtopics.length > 0);
  return {
    lectureId,
    subjectName: lecture.subjectName,
    sectionName: lecture.sectionName,
    date: lecture.date,
    canEdit: lockedReason === null,
    lockedReason,
    hasSyllabus: topics.length > 0,
    recorded: !!saved || topics.some((t) => t.subtopics.some((s) => s.standing === "COMPLETED_HERE" || s.standing === "PARTIAL_HERE")),
    actualDate: saved ? isoDate(saved.actualDate) : lecture.date,
    note: saved?.note ?? null,
    topics,
    extras: (saved?.extras ?? []).map((e) => ({ id: e.id, topicName: e.topicName, subtopicName: e.subtopicName })),
    history: audits.map((a) => ({ at: a.createdAt, by: a.actorLabel ?? "Unknown", summary: a.summary })),
  };
}

/** Why this actor cannot record progress for the class right now, or null when they can. */
function recordingBlock(actor: Actor, lecture: Pick<LectureView, "facultyId" | "status" | "date">): string | null {
  if (lecture.facultyId !== actor.userId) return "Only the teacher of this class can record its progress.";
  if (lecture.status !== "SCHEDULED" && lecture.status !== "COMPLETED") return "This class was cancelled or not held, so it has no progress to record.";
  if (lecture.date > todayIso()) return "This class has not been held yet.";
  return null;
}

const keyOf = (topic: string, sub: string | null | undefined) => `${topic.trim().toLowerCase()}|${(sub ?? "").trim().toLowerCase()}`;

/**
 * Replaces what the teacher recorded for one class with `input`. The syllabus is never touched and never limits the
 * input: any subtopic of the section plan may be recorded in any class, and topics outside the syllabus are kept as
 * extras. Progress rows are never edited; a change voids the old row (who, when) and writes a new one, and the whole
 * save is one transaction with one audit entry holding the before and after.
 */
export async function saveClassProgress(actor: Actor, lectureId: string, input: ClassProgressInput): Promise<ClassProgressView> {
  const lecture = await assertStaffLecture(actor, lectureId);
  const blocked = recordingBlock(actor, lecture);
  if (blocked) throw AppError.forbidden(blocked);
  await authorizeSchedule(actor, "EDIT", "schedule:complete", { departmentId: lecture.departmentId });
  if (input.actualDate > todayIso()) throw AppError.validation("The teaching date cannot be in the future");

  const note = input.note || null;
  const ids = input.subtopics.map((s) => s.id);
  if (new Set(ids).size !== ids.length) throw AppError.validation("A subtopic can only be listed once");
  const extras = input.extras.filter((e, i, all) => all.findIndex((x) => keyOf(x.topicName, x.subtopicName) === keyOf(e.topicName, e.subtopicName)) === i);

  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const current = await tx.lectureSession.findUniqueOrThrow({ where: { id: lectureId }, select: { status: true, facultyId: true, planId: true, plannedSessionId: true } });
    if (current.facultyId !== actor.userId || (current.status !== "SCHEDULED" && current.status !== "COMPLETED")) throw AppError.conflict("This class has changed; reload and try again");

    const wanted = ids.length
      ? await tx.sectionPlanSubtopic.findMany({
          where: { id: { in: ids }, ...(current.planId ? { planId: current.planId } : { id: { in: [] } }) },
          include: { topic: { select: { archivedAt: true } }, progress: { where: { voidedAt: null }, select: { lectureId: true, isFinal: true } } },
        })
      : [];
    if (wanted.length !== ids.length) throw AppError.validation("Select subtopics of this section's syllabus");
    const existing = current.planId ? await tx.teachingProgressRecord.findMany({ where: { lectureId, voidedAt: null }, include: { subtopic: { select: { name: true } } } }) : [];
    const existingBy = new Map(existing.map((r) => [r.subtopicId, r]));
    const date = toDbDate(input.actualDate);

    const toVoid: typeof existing = [];
    const toCreate: { sub: (typeof wanted)[number]; final: boolean }[] = [];
    for (const sub of wanted) {
      const final = input.subtopics.find((s) => s.id === sub.id)?.complete !== false;
      const had = existingBy.get(sub.id);
      if (had && had.isFinal === final && isoDate(had.actualDate) === input.actualDate) continue;
      if (!had && (sub.archivedAt || sub.topic.archivedAt)) throw AppError.validation(`"${sub.name}" has been archived`);
      if (!sub.plannedSessionId) throw AppError.validation(`"${sub.name}" has no planned lecture`);
      if (!final && sub.expectedSessions <= 1) throw AppError.validation(`"${sub.name}" is covered in a single session; mark it completed`);
      if (final && sub.progress.some((p) => p.isFinal && p.lectureId !== lectureId)) throw AppError.conflict(`"${sub.name}" was already completed in another class`);
      if (had) toVoid.push(had);
      toCreate.push({ sub, final });
    }
    for (const r of existing) if (!ids.includes(r.subtopicId)) toVoid.push(r);

    const reason = "Edited by the teacher";
    for (const r of toVoid) await tx.teachingProgressRecord.update({ where: { id: r.id }, data: { voidedAt: new Date(), voidedById: actor.userId, voidReason: reason } });
    for (const { sub, final } of toCreate) {
      try {
        await tx.teachingProgressRecord.create({
          data: { planId: sub.planId, subtopicId: sub.id, topicId: sub.topicId, plannedSessionId: sub.plannedSessionId ?? "", lectureId, isFinal: final, actualDate: date, completedById: actor.userId },
        });
      } catch (err) {
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict(`"${sub.name}" was already completed in another class`);
        throw err;
      }
    }

    const before = await tx.classProgress.findUnique({ where: { lectureId }, include: { extras: { where: { voidedAt: null } } } });
    const saved = await tx.classProgress.upsert({
      where: { lectureId },
      create: { lectureId, facultyId: actor.userId, actualDate: date, note, updatedById: actor.userId },
      update: { actualDate: date, note, updatedById: actor.userId },
    });
    const keep = new Set(extras.map((e) => keyOf(e.topicName, e.subtopicName)));
    const have = new Set((before?.extras ?? []).map((e) => keyOf(e.topicName, e.subtopicName)));
    const removed = (before?.extras ?? []).filter((e) => !keep.has(keyOf(e.topicName, e.subtopicName)));
    const added = extras.filter((e) => !have.has(keyOf(e.topicName, e.subtopicName)));
    if (removed.length) await tx.classExtraCoverage.updateMany({ where: { id: { in: removed.map((e) => e.id) } }, data: { voidedAt: new Date(), voidedById: actor.userId } });
    if (added.length) await tx.classExtraCoverage.createMany({ data: added.map((e) => ({ progressId: saved.id, topicName: e.topicName.trim(), subtopicName: e.subtopicName?.trim() || null, createdById: actor.userId })) });

    const noteChanged = (before?.note ?? null) !== note;
    const dateChanged = !!before && isoDate(before.actualDate) !== input.actualDate;
    if (!toVoid.length && !toCreate.length && !removed.length && !added.length && !noteChanged && !dateChanged && before) return;
    const parts = [
      toCreate.length ? `${toCreate.length} subtopic(s) recorded` : null,
      toVoid.length ? `${toVoid.length} replaced or removed` : null,
      added.length ? `${added.length} extra topic(s) added` : null,
      removed.length ? `${removed.length} extra topic(s) removed` : null,
      noteChanged ? "note changed" : null,
      dateChanged ? "teaching date changed" : null,
    ].filter((p): p is string => p !== null);
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "CLASS_PROGRESS_SAVED",
      targetType: "SCHEDULE",
      targetId: lectureId,
      targetLabel: `${lecture.subjectCode} · ${lecture.sectionName}`,
      summary: `${before ? "Updated" : "Recorded"} class progress: ${parts.join(", ") || "no syllabus subtopics"}`,
      changes: {
        before: { subtopics: existing.map((r) => ({ id: r.subtopicId, name: r.subtopic.name, isFinal: r.isFinal })), extras: (before?.extras ?? []).map((e) => ({ topic: e.topicName, subtopic: e.subtopicName })), note: before?.note ?? null, actualDate: before ? isoDate(before.actualDate) : null },
        after: { subtopics: input.subtopics, extras, note, actualDate: input.actualDate },
      },
    });
  });
  return getClassProgress(actor, lectureId);
}

export interface RecentClassProgress {
  lectureId: string;
  date: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  /** Syllabus subtopics recorded as taught in the class (planned syllabus). */
  subtopics: number;
  /** Topics taught that are outside the syllabus (actual teaching). */
  extras: number;
  note: string | null;
}

export interface UnrecordedClass {
  lectureId: string;
  date: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
}

export interface TeacherProgressSummary {
  windowDays: number;
  recent: RecentClassProgress[];
  /** Classes already held in the window with no class progress recorded. */
  unrecordedTotal: number;
  unrecorded: UnrecordedClass[];
}

/** The signed-in teacher's own recent class progress and held classes still waiting for it. Never reaches other teachers' classes. */
export async function getTeacherProgressSummary(actor: Actor, options: { windowDays?: number; take?: number } = {}): Promise<TeacherProgressSummary> {
  await authorizeSchedule(actor, "VIEW", "schedule:complete");
  const windowDays = options.windowDays ?? 14;
  const take = options.take ?? 5;
  const today = todayIso();
  const from = new Date(`${today}T00:00:00.000Z`);
  from.setUTCDate(from.getUTCDate() - windowDays);
  const unrecordedWhere = { facultyId: actor.userId, status: { in: ["SCHEDULED", "COMPLETED"] as ("SCHEDULED" | "COMPLETED")[] }, date: { gte: from, lt: toDbDate(today) }, classProgress: { is: null } };

  const [rows, unrecordedTotal, unrecorded] = await Promise.all([
    prisma.classProgress.findMany({
      where: { facultyId: actor.userId },
      orderBy: [{ actualDate: "desc" }, { updatedAt: "desc" }],
      take,
      select: {
        lectureId: true,
        actualDate: true,
        note: true,
        extras: { where: { voidedAt: null }, select: { id: true } },
        lecture: { select: { subject: { select: { code: true, name: true } }, section: { select: { name: true } } } },
      },
    }),
    prisma.lectureSession.count({ where: unrecordedWhere }),
    prisma.lectureSession.findMany({
      where: unrecordedWhere,
      orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
      take,
      select: { id: true, date: true, subject: { select: { code: true, name: true } }, section: { select: { name: true } } },
    }),
  ]);
  const covered = rows.length
    ? await prisma.teachingProgressRecord.groupBy({ by: ["lectureId"], where: { lectureId: { in: rows.map((r) => r.lectureId) }, voidedAt: null }, _count: { _all: true } })
    : [];
  const coveredBy = new Map(covered.map((c) => [c.lectureId, c._count._all]));
  return {
    windowDays,
    recent: rows.map((r) => ({
      lectureId: r.lectureId,
      date: isoDate(r.actualDate),
      subjectCode: r.lecture.subject.code,
      subjectName: r.lecture.subject.name,
      sectionName: r.lecture.section.name,
      subtopics: coveredBy.get(r.lectureId) ?? 0,
      extras: r.extras.length,
      note: r.note,
    })),
    unrecordedTotal,
    unrecorded: unrecorded.map((l) => ({ lectureId: l.id, date: isoDate(l.date), subjectCode: l.subject.code, subjectName: l.subject.name, sectionName: l.section.name })),
  };
}
