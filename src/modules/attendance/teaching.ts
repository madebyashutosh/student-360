import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import type { LectureCorrectionInput, MarkInput } from "./schemas";
import { authorizeAttendance, authorizeSessionWrite, clampSlot, departmentScope, hasUnrestrictedWrite } from "./scope";
import { applyCorrection, createSession, loadRoster, queryAssignments, saveDraftMarks, sessionSelect, submitSession, toDate } from "./sessions";
import {
  ATTENDED_STATUSES,
  MAX_SLOT,
  isoDate,
  type ClassAttendanceState,
  type HistoryRow,
  type LectureAttendance,
  type MySection,
  type TeacherClass,
} from "./shared";

const todayIso = () => isoDate(new Date());
const HISTORY_PAGE = 20;
const COUNTED = ["SCHEDULED", "COMPLETED"] as const;

const lectureSelect = {
  id: true,
  date: true,
  startMinutes: true,
  endMinutes: true,
  facultyId: true,
  status: true,
  subjectId: true,
  sectionId: true,
  semester: true,
  academicYear: true,
  attendanceSessionId: true,
  slot: { select: { number: true } },
  subject: { select: { code: true, name: true } },
  section: { select: { name: true, admissionYear: true, program: { select: { name: true, departmentId: true } } } },
} satisfies Prisma.LectureSessionSelect;
type LectureRow = Prisma.LectureSessionGetPayload<{ select: typeof lectureSelect }>;

interface SessionFacts {
  id: string;
  status: "OPEN" | "SUBMITTED";
  records: { status: "PRESENT" | "LATE" | "ABSENT" | "EXCUSED" }[];
}

const slotOf = (l: LectureRow) => clampSlot(l.slot.number, MAX_SLOT);
const classKey = (subjectId: string, sectionId: string, date: string, slot: number) => `${subjectId}|${sectionId}|${date}|${slot}`;

/** Students expected in a class: active in the section and allocated the subject for the semester. */
async function rosterSizes(combos: { sectionId: string; subjectId: string; semester: number }[]): Promise<Map<string, number>> {
  const unique = new Map(combos.map((c) => [`${c.sectionId}|${c.subjectId}|${c.semester}`, c]));
  const entries = await Promise.all(
    [...unique].map(async ([key, c]) => [key, await prisma.studentProfile.count({ where: { sectionId: c.sectionId, academicStatus: "ACTIVE", allocations: { some: { subjectId: c.subjectId, semester: c.semester } } } })] as const),
  );
  return new Map(entries);
}

function stateOf(date: string, session: SessionFacts | undefined, today: string): ClassAttendanceState {
  if (session?.status === "SUBMITTED") return "DONE";
  if (session && session.records.length > 0) return "DRAFT";
  if (date > today) return "UPCOMING";
  return date === today ? "PENDING" : "MISSED";
}

function toClass(l: LectureRow, session: SessionFacts | undefined, sizes: Map<string, number>, today: string): TeacherClass {
  const date = isoDate(l.date);
  const done = session?.status === "SUBMITTED";
  const attended = session ? session.records.filter((r) => ATTENDED_STATUSES.includes(r.status)).length : 0;
  return {
    lectureId: l.id,
    date,
    startMinutes: l.startMinutes,
    endMinutes: l.endMinutes,
    subjectId: l.subjectId,
    subjectCode: l.subject.code,
    subjectName: l.subject.name,
    sectionId: l.sectionId,
    sectionName: l.section.name,
    programName: l.section.program.name,
    admissionYear: l.section.admissionYear,
    semester: l.semester,
    academicYear: l.academicYear,
    students: sizes.get(`${l.sectionId}|${l.subjectId}|${l.semester}`) ?? null,
    state: stateOf(date, session, today),
    sessionId: session?.id ?? null,
    present: done ? attended : null,
    absent: done && session ? session.records.length - attended : null,
  };
}

/** Attendance sessions that belong to the given classes: the linked one, else the one on the same subject, section, date and slot. */
async function sessionsFor(lectures: LectureRow[]): Promise<Map<string, SessionFacts>> {
  if (!lectures.length) return new Map();
  const dates = lectures.map((l) => l.date.getTime());
  const rows = await prisma.attendanceSession.findMany({
    where: {
      OR: [
        { id: { in: lectures.flatMap((l) => (l.attendanceSessionId ? [l.attendanceSessionId] : [])) } },
        { subjectId: { in: [...new Set(lectures.map((l) => l.subjectId))] }, sectionId: { in: [...new Set(lectures.map((l) => l.sectionId))] }, sessionDate: { gte: new Date(Math.min(...dates)), lte: new Date(Math.max(...dates)) } },
      ],
    },
    select: { id: true, status: true, subjectId: true, sectionId: true, sessionDate: true, slot: true, records: { select: { status: true } } },
  });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const byKey = new Map(rows.map((r) => [classKey(r.subjectId, r.sectionId, isoDate(r.sessionDate), r.slot), r]));
  const out = new Map<string, SessionFacts>();
  for (const l of lectures) {
    const found = (l.attendanceSessionId ? byId.get(l.attendanceSessionId) : undefined) ?? byKey.get(classKey(l.subjectId, l.sectionId, isoDate(l.date), slotOf(l)));
    if (found) out.set(l.id, found);
  }
  return out;
}

/** The teacher's classes between two dates (inclusive, YYYY-MM-DD), always limited to their own timetable. */
export async function getTeacherClasses(actor: Actor, range: { from: string; to: string }): Promise<TeacherClass[]> {
  await authorizeAttendance(actor, "VIEW", "attendance:write", {});
  const lectures = await prisma.lectureSession.findMany({
    where: { facultyId: actor.userId, status: { in: [...COUNTED] }, date: { gte: toDate(range.from), lte: toDate(range.to) } },
    select: lectureSelect,
    orderBy: [{ date: "asc" }, { startMinutes: "asc" }],
  });
  const [sessions, sizes] = await Promise.all([sessionsFor(lectures), rosterSizes(lectures)]);
  const today = todayIso();
  return lectures.map((l) => toClass(l, sessions.get(l.id), sizes, today));
}

async function loadOwnLecture(actor: Actor, id: string): Promise<LectureRow> {
  const lecture = await prisma.lectureSession.findUnique({ where: { id }, select: lectureSelect });
  // Someone else's class is reported as missing so its existence is not revealed.
  if (!lecture || (lecture.facultyId !== actor.userId && !hasUnrestrictedWrite(actor))) throw AppError.notFound("Class not found");
  if (!COUNTED.includes(lecture.status as (typeof COUNTED)[number])) throw AppError.conflict("This class was cancelled or not held, so it has no attendance");
  return lecture;
}

/** A scheduled class with its student list, ready for marking. Reading creates nothing. */
export async function getLectureAttendance(actor: Actor, lectureId: string): Promise<LectureAttendance> {
  await authorizeAttendance(actor, "VIEW", "attendance:write", {});
  const lecture = await loadOwnLecture(actor, lectureId);
  const [sessions, sizes] = await Promise.all([sessionsFor([lecture]), rosterSizes([lecture])]);
  const view = toClass(lecture, sessions.get(lecture.id), sizes, todayIso());
  const roster = await loadRoster({ id: view.sessionId, sectionId: lecture.sectionId, subjectId: lecture.subjectId, semester: lecture.semester });
  const submitted = view.state === "DONE";
  let note: string | null = null;
  let canEdit = false;
  const scope = { subjectId: lecture.subjectId, departmentId: lecture.section.program.departmentId, sectionId: lecture.sectionId, academicYear: lecture.academicYear };
  if (submitted) {
    canEdit = await authorizeSessionWrite(actor, "EDIT", scope).then(() => true, () => false);
    note = canEdit ? "Attendance for this class has been submitted. You can still edit it; every change is recorded with your reason." : "Attendance for this class has been submitted.";
  } else if (view.date > todayIso()) note = "This class has not been held yet. You can take attendance on the day of the class.";
  else {
    try {
      await authorizeSessionWrite(actor, "CREATE", { subjectId: lecture.subjectId, departmentId: lecture.section.program.departmentId, sectionId: lecture.sectionId, academicYear: lecture.academicYear });
    } catch {
      note = "You are not assigned to this subject and section.";
    }
  }
  return { lecture: view, roster, submitted, canMark: note === null, canEdit, note };
}

/**
 * Saves or submits attendance for a scheduled class. The attendance session is created here, from the class, and only
 * for the teacher's own timetable entry; nothing about the class, section or schedule can be supplied by the caller.
 */
export async function markLectureAttendance(actor: Actor, lectureId: string, input: MarkInput, submit: boolean): Promise<{ sessionId: string; status: "OPEN" | "SUBMITTED" }> {
  const lecture = await loadOwnLecture(actor, lectureId);
  const date = isoDate(lecture.date);
  if (date > todayIso()) throw AppError.validation("This class has not been held yet");
  const session = await createSession(actor, { subjectId: lecture.subjectId, sectionId: lecture.sectionId, semester: lecture.semester, academicYear: lecture.academicYear, date, slot: slotOf(lecture) });
  const saved = submit ? await submitSession(actor, session.id, input) : await saveDraftMarks(actor, session.id, input);
  return { sessionId: saved.id, status: saved.status };
}

/**
 * Edits submitted attendance for one of the teacher's own classes. All changes share one reason and succeed or fail
 * together; each leaves a correction row and an audit entry, so the original marks stay visible in history.
 */
export async function correctLectureAttendance(actor: Actor, lectureId: string, input: LectureCorrectionInput): Promise<{ changed: number }> {
  const lecture = await loadOwnLecture(actor, lectureId);
  const found = (await sessionsFor([lecture])).get(lecture.id);
  if (!found || found.status !== "SUBMITTED") throw AppError.conflict("Attendance for this class has not been submitted yet");
  const row = await prisma.attendanceSession.findUniqueOrThrow({ where: { id: found.id }, select: sessionSelect });
  await authorizeSessionWrite(actor, "EDIT", { subjectId: row.subjectId, departmentId: row.section.program.departmentId, sectionId: row.sectionId, academicYear: row.academicYear });
  const seen = new Set<string>();
  for (const c of input.changes) {
    if (seen.has(c.studentId)) throw AppError.validation("A student appears more than once");
    seen.add(c.studentId);
  }
  await prisma.$transaction(async (tx) => {
    for (const c of input.changes) await applyCorrection(tx, actor, row, { studentId: c.studentId, status: c.status, reason: input.reason });
  });
  return { changed: input.changes.length };
}

/** The teacher's subject-and-section pairs, with how much attendance has been taken for each. */
export async function getMySections(actor: Actor): Promise<MySection[]> {
  await authorizeAttendance(actor, "VIEW", "attendance:write", {});
  const assignments = await queryAssignments(undefined, { facultyId: actor.userId });
  if (!assignments.length) return [];
  const today = toDate(todayIso());
  const [lectures, sessions] = await Promise.all([
    prisma.lectureSession.findMany({ where: { facultyId: actor.userId, status: { in: [...COUNTED] }, date: { lte: today } }, select: { subjectId: true, sectionId: true, academicYear: true, semester: true } }),
    prisma.attendanceSession.findMany({
      where: { OR: assignments.map((a) => ({ subjectId: a.subjectId, sectionId: a.sectionId, academicYear: a.academicYear })) },
      select: { subjectId: true, sectionId: true, academicYear: true, semester: true, status: true, sessionDate: true },
    }),
  ]);
  const key = (x: { subjectId: string; sectionId: string; academicYear: string }) => `${x.subjectId}|${x.sectionId}|${x.academicYear}`;
  const semesters = new Map<string, number>();
  for (const x of [...sessions, ...lectures]) semesters.set(key(x), Math.max(semesters.get(key(x)) ?? 0, x.semester));
  const sizes = await rosterSizes(assignments.flatMap((a) => (semesters.has(key(a)) ? [{ sectionId: a.sectionId, subjectId: a.subjectId, semester: semesters.get(key(a)) ?? 0 }] : [])));
  return assignments.map((a) => {
    const done = sessions.filter((s) => key(s) === key(a) && s.status === "SUBMITTED");
    const semester = semesters.get(key(a));
    return {
      subjectId: a.subjectId,
      subjectCode: a.subjectCode,
      subjectName: a.subjectName,
      sectionId: a.sectionId,
      sectionName: a.sectionName,
      programName: a.programName,
      admissionYear: a.admissionYear,
      academicYear: a.academicYear,
      students: semester ? (sizes.get(`${a.sectionId}|${a.subjectId}|${semester}`) ?? null) : null,
      held: Math.max(lectures.filter((l) => key(l) === key(a)).length, done.length),
      submitted: done.length,
      lastSubmitted: done.length ? isoDate(done.reduce((m, s) => (s.sessionDate > m ? s.sessionDate : m), done[0].sessionDate)) : null,
    };
  });
}

/** Concise attendance history for the teacher's own subject-sections: one row per class, no student detail. */
export async function getAttendanceHistory(actor: Actor, query: { subjectId?: string; sectionId?: string; page: number }): Promise<{ items: HistoryRow[]; total: number; page: number; pageSize: number }> {
  await authorizeAttendance(actor, "VIEW", "attendance:write", {});
  const assignments = await queryAssignments(undefined, { facultyId: actor.userId });
  const pick = assignments.filter((a) => (!query.subjectId || a.subjectId === query.subjectId) && (!query.sectionId || a.sectionId === query.sectionId));
  if ((query.subjectId || query.sectionId) && pick.length === 0) throw AppError.forbidden("You are not assigned to this subject and section");
  const where: Prisma.AttendanceSessionWhereInput = { OR: pick.length ? pick.map((a) => ({ subjectId: a.subjectId, sectionId: a.sectionId, academicYear: a.academicYear })) : [{ id: "00000000-0000-0000-0000-000000000000" }] };
  const [total, rows] = await Promise.all([
    prisma.attendanceSession.count({ where }),
    prisma.attendanceSession.findMany({
      where,
      select: { id: true, sessionDate: true, status: true, subject: { select: { code: true, name: true } }, section: { select: { name: true, admissionYear: true } }, records: { select: { status: true } } },
      orderBy: [{ sessionDate: "desc" }, { slot: "desc" }],
      skip: (query.page - 1) * HISTORY_PAGE,
      take: HISTORY_PAGE,
    }),
  ]);
  return {
    total,
    page: query.page,
    pageSize: HISTORY_PAGE,
    items: rows.map((r) => ({
      id: r.id,
      date: isoDate(r.sessionDate),
      subjectCode: r.subject.code,
      subjectName: r.subject.name,
      sectionName: r.section.name,
      admissionYear: r.section.admissionYear,
      total: r.records.length,
      present: r.records.filter((x) => ATTENDED_STATUSES.includes(x.status)).length,
      status: r.status,
    })),
  };
}

export interface TeacherSubmissionRow {
  facultyId: string;
  name: string;
  /** Classes that have taken place (up to and including today) in the window. */
  held: number;
  submitted: number;
  /** Marks saved but never submitted. Not counted as absences. */
  drafts: number;
  /** Past classes with nothing saved. Not counted as absences. */
  missed: number;
  /** Today's classes still waiting; not yet late. */
  pendingToday: number;
  /** Oldest class date still without a submission. */
  oldestOutstanding: string | null;
}

/**
 * Teacher-wise attendance submission status over the last `days` days, for staff who read attendance beyond their own
 * classes (department-scoped for HoDs, all for administrators). Only the state of the submission is reported.
 */
export async function getTeacherSubmissionStatus(actor: Actor, days = 14): Promise<TeacherSubmissionRow[]> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const departments = departmentScope(actor, "attendance:read");
  if (departments !== undefined && departments.length === 0) throw AppError.forbidden();
  const today = todayIso();
  const from = new Date(`${today}T00:00:00.000Z`);
  from.setUTCDate(from.getUTCDate() - Math.max(1, Math.min(days, 60)) + 1);
  const lectures = await prisma.lectureSession.findMany({
    where: {
      status: { in: [...COUNTED] },
      date: { gte: from, lte: toDate(today) },
      ...(departments ? { section: { program: { departmentId: { in: departments } } } } : {}),
    },
    select: lectureSelect,
  });
  const sessions = await sessionsFor(lectures);
  const rows = new Map<string, TeacherSubmissionRow>();
  for (const l of lectures) {
    const row = rows.get(l.facultyId) ?? { facultyId: l.facultyId, name: l.facultyId, held: 0, submitted: 0, drafts: 0, missed: 0, pendingToday: 0, oldestOutstanding: null };
    const date = isoDate(l.date);
    const state = stateOf(date, sessions.get(l.id), today);
    row.held += 1;
    if (state === "DONE") row.submitted += 1;
    else {
      if (state === "DRAFT") row.drafts += 1;
      else if (state === "PENDING") row.pendingToday += 1;
      else row.missed += 1;
      if (state !== "PENDING" && (!row.oldestOutstanding || date < row.oldestOutstanding)) row.oldestOutstanding = date;
    }
    rows.set(l.facultyId, row);
  }
  const users = await prisma.user.findMany({ where: { id: { in: [...rows.keys()] } }, select: { id: true, name: true } });
  for (const u of users) {
    const row = rows.get(u.id);
    if (row) row.name = u.name;
  }
  return [...rows.values()].sort((a, b) => b.missed + b.drafts - (a.missed + a.drafts) || a.name.localeCompare(b.name));
}
