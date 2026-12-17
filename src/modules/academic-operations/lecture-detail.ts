import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { loadLectureView, toStudentView, userNames } from "./data";
import { authorizeLectureActor, permitted } from "./placement";
import { listChanges } from "./progress";
import { assertLectureVisible, authorizeDepartmentWrite, isStudentOnly } from "./scope";
import { isoDate, todayIso, type ChangeView, type LectureView } from "./shared";

/** What the signed-in user may do with this class right now: the server's own answer, reused by every write path. */
export interface LectureActions {
  /** A schedule manager of this class's department (may move, restore and reassign). */
  manage: boolean;
  reschedule: boolean;
  cancel: boolean;
  restore: boolean;
  changeFaculty: boolean;
  /** Reassign every future class of the plan that still follows it. Managers only. */
  changePlanFaculty: boolean;
  changeRoom: boolean;
  markNotConducted: boolean;
  convertToRequired: boolean;
  complete: boolean;
  reportIssue: boolean;
}

export interface LectureDetail {
  lecture: LectureView;
  plan: { id: string; facultyId: string; facultyName: string; /** The class was reassigned individually. */ facultyOverridden: boolean } | null;
  original: { date: string; startMinutes: number | null; endMinutes: number | null };
  completion: { completedAt: Date; completedBy: string | null; actualDate: string | null; actualTopic: string | null; remarks: string | null } | null;
  syllabus: {
    planned: { id: string; name: string; topic: string; moduleTitle: string | null; done: boolean }[];
    taught: { id: string; name: string; topic: string; actualDate: string; complete: boolean }[];
  } | null;
  history: ChangeView[];
  actions: LectureActions;
}

const NO_ACTIONS: LectureActions = { manage: false, reschedule: false, cancel: false, restore: false, changeFaculty: false, changePlanFaculty: false, changeRoom: false, markNotConducted: false, convertToRequired: false, complete: false, reportIssue: false };

/** One class with its history, syllabus link and the actions its viewer may take. Students get the timetable facts only. */
export async function getLectureDetail(actor: Actor, id: string): Promise<LectureDetail> {
  const lecture = await loadLectureView(prisma, id);
  await assertLectureVisible(actor, lecture);

  if (isStudentOnly(actor)) return { lecture: toStudentView(lecture), plan: null, original: { date: lecture.originalDate, startMinutes: null, endMinutes: null }, completion: null, syllabus: null, history: [], actions: NO_ACTIONS };

  const [row, history, manager] = await Promise.all([
    prisma.lectureSession.findUniqueOrThrow({ where: { id }, select: { completedById: true, completedAt: true, plan: { select: { id: true, facultyId: true } }, plannedSessionId: true } }),
    listChanges(actor, { lectureId: id }, 100),
    permitted(() => authorizeDepartmentWrite(actor, "EDIT", lecture.departmentId)),
  ]);
  const own = !manager && (await permitted(() => authorizeLectureActor(actor, lecture, "EDIT")));
  const canAct = manager || own;
  const { status } = lecture;

  const first = [...history].reverse().find((c) => c.action === "CREATED");
  const names = await userNames(prisma, [row.completedById, row.plan?.facultyId]);

  const [planned, taught] = await Promise.all([
    row.plannedSessionId
      ? prisma.sectionPlanSubtopic.findMany({
          where: { plannedSessionId: row.plannedSessionId, archivedAt: null, topic: { archivedAt: null } },
          orderBy: [{ topic: { sequence: "asc" } }, { sequence: "asc" }],
          select: { id: true, name: true, topic: { select: { name: true, moduleTitle: true } }, progress: { where: { voidedAt: null, isFinal: true }, select: { id: true }, take: 1 } },
        })
      : Promise.resolve([]),
    prisma.teachingProgressRecord.findMany({ where: { lectureId: id, voidedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true, isFinal: true, actualDate: true, subtopic: { select: { name: true } }, topic: { select: { name: true } } } }),
  ]);

  return {
    lecture,
    plan: row.plan ? { id: row.plan.id, facultyId: row.plan.facultyId, facultyName: names.get(row.plan.facultyId) ?? "Unknown faculty", facultyOverridden: row.plan.facultyId !== lecture.facultyId } : null,
    original: { date: lecture.originalDate, startMinutes: first?.toStart ?? null, endMinutes: first?.toEnd ?? null },
    completion: row.completedAt ? { completedAt: row.completedAt, completedBy: row.completedById ? (names.get(row.completedById) ?? null) : null, actualDate: lecture.actualDate, actualTopic: lecture.actualTopic, remarks: lecture.remarks } : null,
    syllabus: { planned: planned.map((s) => ({ id: s.id, name: s.name, topic: s.topic.name, moduleTitle: s.topic.moduleTitle, done: s.progress.length > 0 })), taught: taught.map((t) => ({ id: t.id, name: t.subtopic.name, topic: t.topic.name, actualDate: isoDate(t.actualDate), complete: t.isFinal })) },
    history,
    actions: {
      manage: manager,
      reschedule: manager && status === "SCHEDULED",
      cancel: manager && status === "SCHEDULED",
      restore: (manager && (status === "CANCELLED" || status === "NOT_CONDUCTED")) || (own && status === "NOT_CONDUCTED"),
      changeFaculty: manager && status === "SCHEDULED",
      changePlanFaculty: manager && !!row.plan && lecture.kind === "BASELINE" && status === "SCHEDULED",
      changeRoom: manager && status === "SCHEDULED",
      markNotConducted: canAct && status === "SCHEDULED",
      convertToRequired: manager && lecture.kind === "EXTRA" && !!lecture.planId && (status === "SCHEDULED" || status === "COMPLETED"),
      complete: canAct && status === "SCHEDULED" && lecture.date <= todayIso(),
      reportIssue: canAct,
    },
  };
}

/** A class the actor may see, for staff-only reads such as the subtopics a class can record. Students are refused. */
export async function assertStaffLecture(actor: Actor, id: string): Promise<LectureView> {
  const lecture = await loadLectureView(prisma, id);
  await assertLectureVisible(actor, lecture);
  if (isStudentOnly(actor)) throw AppError.forbidden();
  return lecture;
}
