import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { distribution, groupBy, overall, sessionRows, studentStats, trend, type GroupRow, type Pct, type SessionFact, type SessionRow, type StudentStat, type TrendPoint } from "./analytics-calc";
import { resolveThreshold } from "./calc";
import { authorizeAttendance, clampSlot, departmentScope, isTeacherOnly } from "./scope";
import { queryAssignments, toDate } from "./sessions";
import { loadThresholds } from "./summary";
import { MAX_SLOT, isoDate, type AttendanceStatusValue } from "./shared";
import type { AnalyticsQuery } from "./schemas";

export type AnalyticsScopeKind = "ALL" | "DEPARTMENT" | "TEACHER" | "MENTOR";

const SESSION_LIMIT = 5000;
const TABLE_LIMIT = 50;
const MISSING_LIMIT = 200;
const MAX_RANGE_DAYS = 366;
const NON_SUBJECT = ["PROGRAM", "DEPARTMENT", "INSTITUTION"] as const;
const NO_MATCH = "00000000-0000-0000-0000-000000000000";

interface Scope {
  kind: AnalyticsScopeKind;
  departmentIds?: string[];
  /** TEACHER: the subject-section pairs the teacher is assigned. */
  pairs: { subjectId: string; sectionId: string; academicYear: string }[];
  /** MENTOR: the students assigned to them. */
  studentIds: string[];
}

/**
 * Who sees what. Administrators everything; teachers only their assigned subject-sections; HoDs, Deans and other
 * department staff their departments; mentors only attendance of their assigned students. Students (self-only) get none.
 * Decided here, on the server, from the actor's grants, never from anything the caller sends.
 */
async function resolveScope(actor: Actor): Promise<Scope> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const departments = departmentScope(actor, "attendance:read");
  if (departments === undefined) return { kind: "ALL", pairs: [], studentIds: [] };
  if (isTeacherOnly(actor)) {
    const assigned = await queryAssignments(undefined, { facultyId: actor.userId });
    return { kind: "TEACHER", pairs: assigned.map((a) => ({ subjectId: a.subjectId, sectionId: a.sectionId, academicYear: a.academicYear })), studentIds: [] };
  }
  if (departments.length > 0) return { kind: "DEPARTMENT", departmentIds: departments, pairs: [], studentIds: [] };
  if (actor.roles.includes("MENTOR")) return { kind: "MENTOR", pairs: [], studentIds: actor.assignedStudentIds ?? [] };
  throw AppError.forbidden();
}

/** Prisma fragment limiting any record with subject and section columns to the scope. */
function pairWhere(scope: Scope): { OR: { subjectId: string; sectionId: string; academicYear: string }[] } | { subjectId: string } {
  return scope.pairs.length ? { OR: scope.pairs } : { subjectId: NO_MATCH };
}

function sessionScopeWhere(scope: Scope): Prisma.AttendanceSessionWhereInput {
  switch (scope.kind) {
    case "ALL":
      return {};
    case "DEPARTMENT":
      return { section: { program: { departmentId: { in: scope.departmentIds ?? [] } } } };
    case "TEACHER":
      return pairWhere(scope);
    case "MENTOR":
      return { records: { some: { studentId: { in: scope.studentIds } } } };
  }
}

function lectureScopeWhere(actor: Actor, scope: Scope): Prisma.LectureSessionWhereInput | null {
  switch (scope.kind) {
    case "ALL":
      return {};
    case "DEPARTMENT":
      return { section: { program: { departmentId: { in: scope.departmentIds ?? [] } } } };
    case "TEACHER":
      return { facultyId: actor.userId, ...pairWhere(scope) };
    case "MENTOR":
      return null;
  }
}

export interface MissingSubmission {
  lectureId: string;
  date: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  teacher: string | null;
  /** NOT_STARTED: nothing saved. DRAFT: marks saved but never submitted. Neither is an absence. */
  state: "NOT_STARTED" | "DRAFT";
}

export interface AnalyticsStudent extends Pct {
  studentId: string;
  name: string;
  institutionalId: string | null;
  section: string;
  batch: number;
  threshold: number | null;
  byStatus: Record<AttendanceStatusValue, number>;
}

export interface AnalyticsOptions {
  sections: { id: string; label: string; batch: number }[];
  subjects: { id: string; code: string; name: string }[];
  batches: number[];
  /** Teachers cannot filter by batch: it would reach beyond their own sections. */
  canFilterBatch: boolean;
}

export interface AttendanceAnalytics {
  scope: AnalyticsScopeKind;
  range: { from: string; to: string };
  threshold: { value: number | null; source: "custom" | "institutional" | "none" };
  overall: Pct & { sessions: number; students: number };
  weekly: TrendPoint[];
  monthly: TrendPoint[];
  distribution: { label: string; count: number }[];
  lowStudents: AnalyticsStudent[];
  lowTotal: number;
  studentsListed: AnalyticsStudent[];
  subjects: GroupRow[];
  sections: GroupRow[];
  batches: GroupRow[];
  sessions: SessionRow[];
  sessionsTotal: number;
  missing: MissingSubmission[];
  /** Sessions skipped because their class was cancelled or not held. */
  excludedSessions: number;
  options: AnalyticsOptions;
  truncated: boolean;
}

const addDays = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

/** Default window: the last 90 days. */
function resolveRange(q: AnalyticsQuery): { from: string; to: string } {
  const today = isoDate(new Date());
  const to = q.to ?? today;
  const from = q.from ?? addDays(to, -89);
  if (from > to) throw AppError.validation("The start date must be on or before the end date");
  if ((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 > MAX_RANGE_DAYS) throw AppError.validation("Choose a date range of one year or less");
  return { from, to };
}

const classKey = (subjectId: string, sectionId: string, date: string, slot: number) => `${subjectId}|${sectionId}|${date}|${slot}`;

/**
 * Attendance analytics for the actor's scope. The source of truth is SUBMITTED attendance sessions; percentages are
 * attended / marked student-records. Drafts and classes with no submission never count as present or absent: they are
 * reported separately as missing submissions. Attendance on a class the timetable cancelled or marked not held is excluded.
 */
export async function getAttendanceAnalytics(actor: Actor, query: AnalyticsQuery): Promise<AttendanceAnalytics> {
  const scope = await resolveScope(actor);
  const range = resolveRange(query);

  if (scope.kind === "TEACHER") {
    if (query.batch !== undefined) throw AppError.forbidden("Batch filters are not available for your role");
    if (query.section && !scope.pairs.some((p) => p.sectionId === query.section)) throw AppError.forbidden("You are not assigned to this section");
    if (query.subject && !scope.pairs.some((p) => p.subjectId === query.subject && (!query.section || p.sectionId === query.section))) throw AppError.forbidden("You are not assigned to this subject");
  }

  const filters: Prisma.AttendanceSessionWhereInput = {
    ...(query.section ? { sectionId: query.section } : {}),
    ...(query.subject ? { subjectId: query.subject } : {}),
    ...(query.batch !== undefined ? { section: { admissionYear: query.batch } } : {}),
  };
  const where: Prisma.AttendanceSessionWhereInput = {
    AND: [{ status: "SUBMITTED", sessionDate: { gte: toDate(range.from), lte: toDate(range.to) } }, filters, sessionScopeWhere(scope)],
  };
  const rows = await prisma.attendanceSession.findMany({
    where,
    take: SESSION_LIMIT + 1,
    orderBy: { sessionDate: "desc" },
    select: {
      id: true,
      sessionDate: true,
      slot: true,
      subjectId: true,
      sectionId: true,
      subject: { select: { code: true, name: true } },
      section: { select: { name: true, admissionYear: true, programId: true, program: { select: { name: true, departmentId: true } } } },
      records: { where: scope.kind === "MENTOR" ? { studentId: { in: scope.studentIds } } : {}, select: { studentId: true, status: true } },
    },
  });
  const truncated = rows.length > SESSION_LIMIT;
  const page = truncated ? rows.slice(0, SESSION_LIMIT) : rows;

  // Attendance taken for a class the timetable later cancelled or marked not held does not count.
  const dead = page.length
    ? await prisma.lectureSession.findMany({
        where: { status: { in: ["CANCELLED", "NOT_CONDUCTED"] }, date: { gte: toDate(range.from), lte: toDate(range.to) }, subjectId: { in: [...new Set(page.map((s) => s.subjectId))] }, sectionId: { in: [...new Set(page.map((s) => s.sectionId))] } },
        select: { subjectId: true, sectionId: true, date: true, slot: { select: { number: true } }, attendanceSessionId: true },
      })
    : [];
  const deadSessionIds = new Set(dead.flatMap((l) => (l.attendanceSessionId ? [l.attendanceSessionId] : [])));
  const deadKeys = new Set(dead.map((l) => classKey(l.subjectId, l.sectionId, isoDate(l.date), clampSlot(l.slot.number, MAX_SLOT))));
  // A live class in the same slot (a replacement) keeps the attendance: only exclude when no live lecture holds the key.
  const live = dead.length
    ? await prisma.lectureSession.findMany({ where: { status: { in: ["SCHEDULED", "COMPLETED"] }, date: { gte: toDate(range.from), lte: toDate(range.to) }, subjectId: { in: [...new Set(dead.map((l) => l.subjectId))] }, sectionId: { in: [...new Set(dead.map((l) => l.sectionId))] } }, select: { subjectId: true, sectionId: true, date: true, slot: { select: { number: true } } } })
    : [];
  const liveKeys = new Set(live.map((l) => classKey(l.subjectId, l.sectionId, isoDate(l.date), clampSlot(l.slot.number, MAX_SLOT))));
  const excluded = page.filter((s) => deadSessionIds.has(s.id) || (deadKeys.has(classKey(s.subjectId, s.sectionId, isoDate(s.sessionDate), s.slot)) && !liveKeys.has(classKey(s.subjectId, s.sectionId, isoDate(s.sessionDate), s.slot))));
  const excludedIds = new Set(excluded.map((s) => s.id));

  const facts: SessionFact[] = page
    .filter((s) => !excludedIds.has(s.id) && s.records.length > 0)
    .map((s) => ({
      id: s.id,
      date: isoDate(s.sessionDate),
      subjectId: s.subjectId,
      subjectCode: s.subject.code,
      subjectName: s.subject.name,
      sectionId: s.sectionId,
      sectionName: s.section.name,
      programId: s.section.programId,
      programName: s.section.program.name,
      departmentId: s.section.program.departmentId,
      batch: s.section.admissionYear,
      records: s.records,
    }));

  const thresholds = await loadThresholds(new Date());
  const override = query.threshold ?? null;
  const stats = studentStats(facts, (ctx) => resolveThreshold(thresholds, { ...ctx, admissionYear: ctx.batch, subjectId: query.subject }, new Date(), query.subject ? undefined : [...NON_SUBJECT])?.minPercent ?? null, override);
  const byStudent = new Map(stats.map((s) => [s.studentId, s]));
  const total = overall(facts);
  const thresholdValue = override ?? (stats.find((s) => s.threshold !== null)?.threshold ?? null);

  const below = stats.filter((s) => s.below).sort((a, b) => (a.percent ?? 0) - (b.percent ?? 0));
  const listed = (query.status ? stats.filter((s) => s.byStatus[query.status as AttendanceStatusValue] > 0) : stats).sort((a, b) => (a.percent ?? 101) - (b.percent ?? 101));
  const named = await namesFor([...below.slice(0, TABLE_LIMIT), ...listed.slice(0, TABLE_LIMIT)]);

  const [missing, options] = await Promise.all([missingSubmissions(actor, scope, query, range), buildOptions(scope)]);
  const sessions = sessionRows(facts);

  return {
    scope: scope.kind,
    range,
    threshold: { value: thresholdValue, source: override !== null ? "custom" : thresholdValue !== null ? "institutional" : "none" },
    overall: { ...total, sessions: facts.length, students: stats.length },
    weekly: trend(facts, "week"),
    monthly: trend(facts, "month"),
    distribution: distribution(stats.flatMap((s) => (s.percent === null ? [] : [s.percent]))),
    lowStudents: below.slice(0, TABLE_LIMIT).map((s) => toStudent(s, named)),
    lowTotal: below.length,
    studentsListed: query.status ? listed.slice(0, TABLE_LIMIT).map((s) => toStudent(s, named)) : [],
    subjects: groupBy(facts, (f) => ({ key: f.subjectId, label: `${f.subjectCode} · ${f.subjectName}` }), byStudent),
    sections: groupBy(facts, (f) => ({ key: f.sectionId, label: `${f.programName} · ${f.batch} · ${f.sectionName}` }), byStudent),
    batches: groupBy(facts, (f) => ({ key: String(f.batch), label: `Batch ${f.batch}` }), byStudent),
    sessions: sessions.slice(0, TABLE_LIMIT),
    sessionsTotal: sessions.length,
    missing,
    excludedSessions: excluded.length,
    options,
    truncated,
  };
}

async function namesFor(students: StudentStat[]): Promise<Map<string, { name: string; institutionalId: string | null }>> {
  const ids = [...new Set(students.map((s) => s.studentId))];
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true, profile: { select: { institutionalId: true } } } }) : [];
  return new Map(users.map((u) => [u.id, { name: u.name, institutionalId: u.profile?.institutionalId ?? null }]));
}

function toStudent(s: StudentStat, names: Map<string, { name: string; institutionalId: string | null }>): AnalyticsStudent {
  const n = names.get(s.studentId);
  return { studentId: s.studentId, name: n?.name ?? "Unknown student", institutionalId: n?.institutionalId ?? null, section: s.sectionName, batch: s.batch, attended: s.attended, marked: s.marked, percent: s.percent, threshold: s.threshold, byStatus: s.byStatus };
}

/** Held classes in the range with no submitted attendance. Today is excluded: the class may still be taken. */
async function missingSubmissions(actor: Actor, scope: Scope, query: AnalyticsQuery, range: { from: string; to: string }): Promise<MissingSubmission[]> {
  const scoped = lectureScopeWhere(actor, scope);
  const last = addDays(isoDate(new Date()), -1);
  const to = range.to < last ? range.to : last;
  if (!scoped || range.from > to) return [];
  const lectures = await prisma.lectureSession.findMany({
    where: {
      AND: [
        { status: { in: ["SCHEDULED", "COMPLETED"] }, date: { gte: toDate(range.from), lte: toDate(to) } },
        scoped,
        { ...(query.section ? { sectionId: query.section } : {}), ...(query.subject ? { subjectId: query.subject } : {}), ...(query.batch !== undefined ? { section: { admissionYear: query.batch } } : {}) },
      ],
    },
    orderBy: [{ date: "desc" }, { startMinutes: "asc" }],
    take: MISSING_LIMIT * 4,
    select: { id: true, date: true, facultyId: true, subjectId: true, sectionId: true, attendanceSessionId: true, slot: { select: { number: true } }, subject: { select: { code: true, name: true } }, section: { select: { name: true } } },
  });
  if (!lectures.length) return [];
  const sessions = await prisma.attendanceSession.findMany({
    where: { OR: [{ id: { in: lectures.flatMap((l) => (l.attendanceSessionId ? [l.attendanceSessionId] : [])) } }, { subjectId: { in: [...new Set(lectures.map((l) => l.subjectId))] }, sectionId: { in: [...new Set(lectures.map((l) => l.sectionId))] }, sessionDate: { gte: toDate(range.from), lte: toDate(to) } }] },
    select: { id: true, status: true, subjectId: true, sectionId: true, sessionDate: true, slot: true, _count: { select: { records: true } } },
  });
  const byId = new Map(sessions.map((s) => [s.id, s]));
  const byKey = new Map(sessions.map((s) => [classKey(s.subjectId, s.sectionId, isoDate(s.sessionDate), s.slot), s]));
  const gaps = lectures.flatMap((l) => {
    const found = (l.attendanceSessionId ? byId.get(l.attendanceSessionId) : undefined) ?? byKey.get(classKey(l.subjectId, l.sectionId, isoDate(l.date), clampSlot(l.slot.number, MAX_SLOT)));
    return found?.status === "SUBMITTED" ? [] : [{ l, state: found && found._count.records > 0 ? ("DRAFT" as const) : ("NOT_STARTED" as const) }];
  });
  const shown = gaps.slice(0, MISSING_LIMIT);
  const teachers = scope.kind === "TEACHER" ? new Map<string, string>() : new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(shown.map((g) => g.l.facultyId))] } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  return shown.map(({ l, state }) => ({ lectureId: l.id, date: isoDate(l.date), subjectCode: l.subject.code, subjectName: l.subject.name, sectionName: l.section.name, teacher: teachers.get(l.facultyId) ?? null, state }));
}

/** Filter choices limited to what the actor may see, so a filter can never reach outside their scope. */
async function buildOptions(scope: Scope): Promise<AnalyticsOptions> {
  const known = await prisma.attendanceSession.findMany({
    where: sessionScopeWhere(scope),
    distinct: ["subjectId", "sectionId"],
    take: 1000,
    select: { subject: { select: { id: true, code: true, name: true } }, section: { select: { id: true, name: true, admissionYear: true, program: { select: { name: true } } } } },
  });
  const sections = new Map(known.map((k) => [k.section.id, { id: k.section.id, label: `${k.section.program.name} · ${k.section.admissionYear} · ${k.section.name}`, batch: k.section.admissionYear }]));
  const subjects = new Map(known.map((k) => [k.subject.id, k.subject]));
  const sectionList = [...sections.values()].sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  return {
    sections: sectionList,
    subjects: [...subjects.values()].sort((a, b) => a.code.localeCompare(b.code)),
    batches: [...new Set(sectionList.map((s) => s.batch))].sort((a, b) => b - a),
    canFilterBatch: scope.kind !== "TEACHER",
  };
}
