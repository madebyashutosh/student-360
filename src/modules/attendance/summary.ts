import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { studentScopeFilter } from "@/modules/access";
import { loadStructure } from "@/modules/institution";
import { attendancePercent, evaluateEligibility, resolveThreshold, type ThresholdCandidate } from "./calc";
import { authorizeAttendance, authorizeStudentAttendance, departmentScope } from "./scope";
import { knownAcademicYears } from "./sessions";
import {
  ATTENDED_STATUSES,
  isoDate,
  toNumber,
  type AttendanceDashboard,
  type AttendanceFilterOptions,
  type AttendanceFilters,
  type AttendanceStatusValue,
  type EligibilityReport,
  type EligibilityRow,
  type EligibilityStatus,
  type ReportRow,
  type SemesterAttendance,
  type StudentAttendanceRecord,
  type SubjectAttendance,
} from "./shared";

const ROW_LIMIT = 3000;
const HISTORY_LIMIT = 300;
const NON_SUBJECT_LEVELS = ["PROGRAM", "DEPARTMENT", "INSTITUTION"] as const;

export async function loadThresholds(asOf: Date): Promise<ThresholdCandidate[]> {
  const rows = await prisma.attendanceThreshold.findMany({
    where: { effectiveFrom: { lte: asOf }, OR: [{ effectiveTo: null }, { effectiveTo: { gt: asOf } }] },
  });
  return rows.map((t) => ({
    level: t.level,
    departmentId: t.departmentId,
    programId: t.programId,
    admissionYear: t.admissionYear,
    subjectId: t.subjectId,
    minPercent: toNumber(t.minPercent),
    effectiveFrom: t.effectiveFrom,
    effectiveTo: t.effectiveTo,
  }));
}

export async function getAttendanceFilterOptions(actor: Actor): Promise<AttendanceFilterOptions> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const scope = departmentScope(actor, "attendance:read");
  const [structure, subjects, academicYears] = await Promise.all([
    loadStructure({ includeInactive: true, departmentIds: scope }),
    prisma.subject.findMany({
      where: scope ? { offerings: { some: { departmentId: { in: scope } } } } : {},
      select: { id: true, code: true, name: true, offerings: { where: scope ? { departmentId: { in: scope } } : {}, select: { departmentId: true, semester: true, programId: true, admissionYear: true, sectionId: true, academicYear: true } } },
      orderBy: { code: "asc" },
      take: 2000,
    }),
    knownAcademicYears(),
  ]);
  return { structure, subjects, academicYears };
}

// ---------- one student ----------

interface Tally {
  attended: number;
  conducted: number;
}

function subjectRow(base: { subjectId: string; subjectCode: string; subjectName: string }, t: Tally, threshold: number | null): SubjectAttendance {
  const ev = evaluateEligibility(t.attended, t.conducted, threshold);
  return { ...base, ...t, percent: attendancePercent(t.attended, t.conducted), threshold, status: ev.status, reason: ev.reason };
}

/** A student's semester-wise and subject-wise attendance, with history. Students see only their own. */
export async function getStudentAttendance(actor: Actor, studentId: string, asOf: Date = new Date()): Promise<StudentAttendanceRecord> {
  await authorizeStudentAttendance(actor, studentId, "VIEW");

  const [user, records, allocations, thresholds, corrections] = await Promise.all([
    prisma.user.findUnique({
      where: { id: studentId },
      select: {
        name: true,
        profile: { select: { institutionalId: true, departmentId: true, department: { select: { name: true } } } },
        studentProfile: { select: { admissionYear: true, semester: true, section: { select: { name: true, programId: true, program: { select: { name: true } } } } } },
      },
    }),
    prisma.attendanceRecord.findMany({
      where: { studentId, session: { status: "SUBMITTED", sessionDate: { lte: asOf } } },
      select: {
        status: true,
        session: { select: { id: true, sessionDate: true, slot: true, semester: true, academicYear: true, section: { select: { programId: true, admissionYear: true, program: { select: { departmentId: true } } } }, subject: { select: { id: true, code: true, name: true } } } },
      },
    }),
    prisma.subjectAllocation.findMany({ where: { studentId }, select: { semester: true, academicYear: true, subject: { select: { id: true, code: true, name: true } } } }),
    loadThresholds(asOf),
    prisma.attendanceCorrection.findMany({
      where: { studentId },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: { session: { select: { sessionDate: true, subject: { select: { code: true } } } }, student: { select: { user: { select: { name: true } } } } },
    }),
  ]);
  if (!user?.studentProfile) throw AppError.notFound("Student not found");

  // Department comes from where the student sits (session section / profile), never from the subject's home value.
  type Subject = { id: string; code: string; name: string; departmentId: string | undefined };
  const semesters = new Map<number, { year: string | null; subjects: Map<string, { subject: Subject; programId: string | null; admissionYear: number | null; tally: Tally }> }>();
  const bucket = (semester: number) => {
    let s = semesters.get(semester);
    if (!s) semesters.set(semester, (s = { year: null, subjects: new Map() }));
    return s;
  };
  for (const a of allocations) {
    const s = bucket(a.semester);
    s.year = s.year ?? a.academicYear;
    if (!s.subjects.has(a.subject.id)) s.subjects.set(a.subject.id, { subject: { ...a.subject, departmentId: user.profile?.departmentId ?? undefined }, programId: null, admissionYear: null, tally: { attended: 0, conducted: 0 } });
  }
  for (const r of records) {
    const s = bucket(r.session.semester);
    s.year = r.session.academicYear;
    const entry = s.subjects.get(r.session.subject.id) ?? { subject: { ...r.session.subject, departmentId: r.session.section.program.departmentId }, programId: r.session.section.programId, admissionYear: r.session.section.admissionYear, tally: { attended: 0, conducted: 0 } };
    entry.programId = r.session.section.programId;
    entry.admissionYear = r.session.section.admissionYear;
    entry.tally.conducted += 1;
    if (ATTENDED_STATUSES.includes(r.status)) entry.tally.attended += 1;
    s.subjects.set(r.session.subject.id, entry);
  }

  const fallbackProgram = user.studentProfile.section?.programId ?? null;
  const fallbackYear = user.studentProfile.admissionYear;
  const result: SemesterAttendance[] = [...semesters.entries()]
    .sort(([a], [b]) => b - a)
    .map(([semester, s]) => {
      const subjects = [...s.subjects.values()]
        .sort((a, b) => a.subject.code.localeCompare(b.subject.code))
        .map((e) => {
          const t = resolveThreshold(thresholds, { departmentId: e.subject.departmentId, programId: e.programId ?? fallbackProgram, admissionYear: e.admissionYear ?? fallbackYear, subjectId: e.subject.id }, asOf);
          return subjectRow({ subjectId: e.subject.id, subjectCode: e.subject.code, subjectName: e.subject.name }, e.tally, t?.minPercent ?? null);
        });
      const total = subjects.reduce<Tally>((acc, x) => ({ attended: acc.attended + x.attended, conducted: acc.conducted + x.conducted }), { attended: 0, conducted: 0 });
      const first = [...s.subjects.values()][0];
      const overall = resolveThreshold(thresholds, { departmentId: first?.subject.departmentId, programId: first?.programId ?? fallbackProgram, admissionYear: first?.admissionYear ?? fallbackYear }, asOf, [...NON_SUBJECT_LEVELS]);
      const ev = evaluateEligibility(total.attended, total.conducted, overall?.minPercent ?? null);
      return { semester, academicYear: s.year, ...total, percent: attendancePercent(total.attended, total.conducted), threshold: overall?.minPercent ?? null, status: ev.status, reason: ev.reason, subjects };
    });

  const history = records
    .map((r) => ({ sessionId: r.session.id, date: isoDate(r.session.sessionDate), slot: r.session.slot, subjectCode: r.session.subject.code, subjectName: r.session.subject.name, semester: r.session.semester, status: r.status as AttendanceStatusValue }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.slot - a.slot)
    .slice(0, HISTORY_LIMIT);

  return {
    student: {
      id: studentId,
      name: user.name,
      institutionalId: user.profile?.institutionalId ?? null,
      department: user.profile?.department?.name ?? null,
      program: user.studentProfile.section?.program.name ?? null,
      admissionYear: user.studentProfile.admissionYear,
      section: user.studentProfile.section?.name ?? null,
      currentSemester: user.studentProfile.semester,
    },
    semesters: result,
    history,
    corrections: corrections.map((c) => ({
      id: c.id,
      studentId: c.studentId,
      studentName: c.student.user.name,
      fromStatus: c.fromStatus,
      toStatus: c.toStatus,
      reason: c.reason,
      correctedBy: c.correctedBy,
      createdAt: c.createdAt,
      date: isoDate(c.session.sessionDate),
      subjectCode: c.session.subject.code,
    })),
  };
}

// ---------- groups of students ----------

interface TallyRow {
  studentId: string;
  subjectId: string;
  semester: number;
  attended: bigint;
  conducted: bigint;
}

/** One row per student and allocated subject, with eligibility. The base of every group view. */
async function loadSubjectRows(actor: Actor, filters: AttendanceFilters): Promise<{ rows: EligibilityRow[]; truncated: boolean; sessions: number; subjectIds: Set<string> }> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const scope = departmentScope(actor, "attendance:read");
  const userFilter = studentScopeFilter(actor, "attendance:read");

  const allocations = await prisma.subjectAllocation.findMany({
    where: {
      ...(filters.semester ? { semester: filters.semester } : {}),
      ...(filters.subject ? { subjectId: filters.subject } : {}),
      ...(filters.academicYear ? { academicYear: filters.academicYear } : {}),
      student: {
        ...(filters.program ? { section: { programId: filters.program } } : {}),
        ...(filters.year ? { admissionYear: filters.year } : {}),
        ...(filters.section ? { sectionId: filters.section } : {}),
        user: { AND: [...(filters.dept ? [{ profile: { departmentId: filters.dept } }] : []), ...(scope ? [{ profile: { departmentId: { in: scope } } }] : []), ...(userFilter ? [userFilter] : [])] },
        academicStatus: "ACTIVE",
      },
    },
    select: {
      studentId: true,
      semester: true,
      subject: { select: { id: true, code: true } },
      student: { select: { admissionYear: true, section: { select: { programId: true, name: true, program: { select: { name: true } } } }, user: { select: { name: true, profile: { select: { institutionalId: true, departmentId: true } } } } } },
    },
    orderBy: [{ studentId: "asc" }, { subjectId: "asc" }],
    take: ROW_LIMIT + 1,
  });
  const truncated = allocations.length > ROW_LIMIT;
  const page = truncated ? allocations.slice(0, ROW_LIMIT) : allocations;

  const studentIds = [...new Set(page.map((a) => a.studentId))];
  const tallies = studentIds.length
    ? await prisma.$queryRaw<TallyRow[]>(Prisma.sql`
        SELECT r."studentId", s."subjectId", s."semester",
               COUNT(*) FILTER (WHERE r."status"::text IN (${Prisma.join([...ATTENDED_STATUSES])})) AS attended,
               COUNT(*) AS conducted
        FROM "attendance_record" r
        JOIN "attendance_session" s ON s."id" = r."sessionId"
        WHERE s."status" = 'SUBMITTED' AND r."studentId" IN (${Prisma.join(studentIds)})
        GROUP BY r."studentId", s."subjectId", s."semester"`)
    : [];
  const tallyBy = new Map(tallies.map((t) => [`${t.studentId}:${t.subjectId}:${t.semester}`, { attended: Number(t.attended), conducted: Number(t.conducted) }]));

  const thresholds = await loadThresholds(new Date());
  const rows: EligibilityRow[] = page.map((a) => {
    const t = tallyBy.get(`${a.studentId}:${a.subject.id}:${a.semester}`) ?? { attended: 0, conducted: 0 };
    const threshold = resolveThreshold(thresholds, { departmentId: a.student.user.profile?.departmentId ?? undefined, programId: a.student.section?.programId, admissionYear: a.student.admissionYear, subjectId: a.subject.id })?.minPercent ?? null;
    const ev = evaluateEligibility(t.attended, t.conducted, threshold);
    return {
      studentId: a.studentId,
      name: a.student.user.name,
      institutionalId: a.student.user.profile?.institutionalId ?? null,
      program: a.student.section?.program.name ?? null,
      admissionYear: a.student.admissionYear,
      section: a.student.section?.name ?? null,
      semester: a.semester,
      subjectId: a.subject.id,
      subjectCode: a.subject.code,
      ...t,
      percent: attendancePercent(t.attended, t.conducted),
      threshold,
      status: ev.status,
      reason: ev.reason,
    };
  });

  const sessions = await prisma.attendanceSession.count({
    where: {
      status: "SUBMITTED",
      ...(filters.section ? { sectionId: filters.section } : {}),
      ...(filters.semester ? { semester: filters.semester } : {}),
      ...(filters.subject ? { subjectId: filters.subject } : {}),
      ...(filters.academicYear ? { academicYear: filters.academicYear } : {}),
      section: {
        ...(filters.program ? { programId: filters.program } : {}),
        ...(filters.year ? { admissionYear: filters.year } : {}),
        program: { ...(scope ? { departmentId: { in: scope } } : {}), ...(filters.dept ? { departmentId: filters.dept } : {}) },
      },
    },
  });
  return { rows, truncated, sessions, subjectIds: new Set(page.map((a) => a.subject.id)) };
}

const emptyCounts = (): Record<EligibilityStatus, number> => ({ ELIGIBLE: 0, BELOW_THRESHOLD: 0, NOT_EVALUATED: 0 });

/** Semester-level status per student: overall percentage against the program / department / institution threshold. */
async function rollupSemesters(rows: EligibilityRow[]): Promise<EligibilityRow[]> {
  const thresholds = await loadThresholds(new Date());
  const meta = await prisma.studentProfile.findMany({
    where: { userId: { in: [...new Set(rows.map((r) => r.studentId))] } },
    select: { userId: true, admissionYear: true, section: { select: { programId: true } }, user: { select: { profile: { select: { departmentId: true } } } } },
  });
  const ctx = new Map(meta.map((m) => [m.userId, { programId: m.section?.programId ?? null, admissionYear: m.admissionYear, departmentId: m.user.profile?.departmentId ?? null }]));
  const groups = new Map<string, EligibilityRow>();
  for (const r of rows) {
    const key = `${r.studentId}:${r.semester}`;
    const g = groups.get(key) ?? { ...r, subjectId: null, subjectCode: null, attended: 0, conducted: 0, percent: null, threshold: null, status: "NOT_EVALUATED" as const, reason: null };
    g.attended += r.attended;
    g.conducted += r.conducted;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => {
    const c = ctx.get(g.studentId);
    const threshold = resolveThreshold(thresholds, { departmentId: c?.departmentId, programId: c?.programId, admissionYear: c?.admissionYear }, new Date(), [...NON_SUBJECT_LEVELS])?.minPercent ?? null;
    const ev = evaluateEligibility(g.attended, g.conducted, threshold);
    return { ...g, percent: attendancePercent(g.attended, g.conducted), threshold, status: ev.status, reason: ev.reason };
  });
}

const byStatus = (rows: EligibilityRow[], status?: EligibilityStatus) => (status ? rows.filter((r) => r.status === status) : rows);

function summarise(rows: EligibilityRow[]): EligibilityReport["counts"] {
  const counts = emptyCounts();
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

/** Students against their threshold, per subject or per semester. Zero sessions is "not evaluated", never "below". */
export async function getEligibilityReport(
  actor: Actor,
  filters: AttendanceFilters,
  view: "subject" | "semester" = "subject",
): Promise<EligibilityReport & { truncated: boolean }> {
  const base = await loadSubjectRows(actor, filters);
  const rows = view === "subject" ? base.rows : await rollupSemesters(base.rows);
  const counts = summarise(rows);
  const filtered = byStatus(rows, filters.status).sort(
    (a, b) => ({ BELOW_THRESHOLD: 0, NOT_EVALUATED: 1, ELIGIBLE: 2 })[a.status] - ({ BELOW_THRESHOLD: 0, NOT_EVALUATED: 1, ELIGIBLE: 2 })[b.status] || (a.percent ?? 101) - (b.percent ?? 101) || a.name.localeCompare(b.name),
  );
  return { rows: filtered, counts, total: rows.length, truncated: base.truncated };
}

export async function getAttendanceDashboard(actor: Actor, filters: AttendanceFilters): Promise<AttendanceDashboard & { truncated: boolean }> {
  const base = await loadSubjectRows(actor, filters);
  const semesterRows = await rollupSemesters(base.rows);
  const totals = base.rows.reduce((acc, r) => ({ attended: acc.attended + r.attended, conducted: acc.conducted + r.conducted }), { attended: 0, conducted: 0 });

  const subjects = await prisma.subject.findMany({ where: { id: { in: [...base.subjectIds] } }, select: { id: true, code: true, name: true } });
  const subjectStats = subjects
    .map((s) => {
      const rs = base.rows.filter((r) => r.subjectId === s.id);
      const sum = rs.reduce((acc, r) => ({ attended: acc.attended + r.attended, conducted: acc.conducted + r.conducted }), { attended: 0, conducted: 0 });
      return {
        subjectId: s.id,
        code: s.code,
        name: s.name,
        sessions: rs.length ? Math.max(...rs.map((r) => r.conducted)) : 0,
        percent: attendancePercent(sum.attended, sum.conducted),
        below: rs.filter((r) => r.status === "BELOW_THRESHOLD").length,
        evaluated: rs.filter((r) => r.status !== "NOT_EVALUATED").length,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));

  const scope = departmentScope(actor, "attendance:read");
  const openSessions = await prisma.attendanceSession.count({ where: { status: "OPEN", ...(scope ? { section: { program: { departmentId: { in: scope } } } } : {}) } });

  return {
    studentsTracked: new Set(base.rows.map((r) => r.studentId)).size,
    subjects: base.subjectIds.size,
    sessionsConducted: base.sessions,
    overallPercent: attendancePercent(totals.attended, totals.conducted),
    counts: summarise(semesterRows),
    subjectStats,
    openSessions,
    truncated: base.truncated,
  };
}

export type ReportGroup = "program" | "section" | "semester" | "subject";

/** Program-, section-, semester- or subject-wise report with eligibility counts. */
export async function getAttendanceReport(actor: Actor, filters: AttendanceFilters, groupBy: ReportGroup): Promise<{ rows: ReportRow[]; truncated: boolean }> {
  const base = await loadSubjectRows(actor, filters);
  const rows = groupBy === "subject" ? base.rows : await rollupSemesters(base.rows);
  const keyOf = (r: EligibilityRow) => ({ program: r.program ?? "No program", section: `${r.program ?? "No program"} · ${r.admissionYear} · ${r.section ?? "No section"}`, semester: `Semester ${r.semester}`, subject: r.subjectCode ?? "—" })[groupBy];
  const groups = new Map<string, EligibilityRow[]>();
  for (const r of rows) groups.set(keyOf(r), [...(groups.get(keyOf(r)) ?? []), r]);
  const out = [...groups.entries()]
    .map(([group, rs]): ReportRow => {
      const sum = rs.reduce((acc, r) => ({ attended: acc.attended + r.attended, conducted: acc.conducted + r.conducted }), { attended: 0, conducted: 0 });
      const counts = summarise(rs);
      return { group, students: new Set(rs.map((r) => r.studentId)).size, ...sum, percent: attendancePercent(sum.attended, sum.conducted), eligible: counts.ELIGIBLE, below: counts.BELOW_THRESHOLD, notEvaluated: counts.NOT_EVALUATED };
    })
    .sort((a, b) => a.group.localeCompare(b.group, undefined, { numeric: true }));
  return { rows: out, truncated: base.truncated };
}
