import { findApplicableOfferings } from "@/modules/subjects";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit";
import { assertSemesterConfigured, loadStructure } from "@/modules/institution";
import type { CorrectionInput, MarkInput, SessionInput, SessionListQuery } from "./schemas";
import { actorLabel, assertAssigned, assertOwnScheduledClass, auditActor, authorizeAttendance, authorizeSessionWrite, departmentScope, hasUnrestrictedWrite, isTeacherOnly } from "./scope";
import {
  ATTENDED_STATUSES,
  MAX_SLOT,
  isoDate,
  type AssignmentView,
  type AttendanceOptions,
  type AttendanceStatusValue,
  type CorrectionView,
  type RosterEntry,
  type SessionDetail,
  type SessionView,
} from "./shared";
import { sectionTitle } from "@/modules/institution/shared";

const PAGE_SIZE = 25;

export const sessionSelect = {
  id: true,
  subjectId: true,
  sectionId: true,
  semester: true,
  academicYear: true,
  sessionDate: true,
  slot: true,
  topic: true,
  status: true,
  createdAt: true,
  submittedAt: true,
  subject: { select: { code: true, name: true } },
  section: { select: { name: true, admissionYear: true, program: { select: { name: true, code: true, departmentId: true } } } },
  records: { select: { status: true } },
} satisfies Prisma.AttendanceSessionSelect;

export type SessionRow = Prisma.AttendanceSessionGetPayload<{ select: typeof sessionSelect }>;

export function toSessionView(s: SessionRow): SessionView {
  return {
    id: s.id,
    subjectId: s.subjectId,
    subjectCode: s.subject.code,
    subjectName: s.subject.name,
    sectionId: s.sectionId,
    sectionName: s.section.name,
    programName: s.section.program.name,
    admissionYear: s.section.admissionYear,
    semester: s.semester,
    academicYear: s.academicYear,
    date: isoDate(s.sessionDate),
    slot: s.slot,
    topic: s.topic,
    status: s.status,
    records: s.records.length,
    present: s.records.filter((r) => ATTENDED_STATUSES.includes(r.status)).length,
    createdAt: s.createdAt,
    submittedAt: s.submittedAt,
  };
}

export const toDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

function assertNotFuture(date: string) {
  const limit = Date.now() + 24 * 60 * 60 * 1000;
  if (toDate(date).getTime() > limit) throw AppError.validation("Attendance cannot be recorded for a future date");
}

/** Years offered in selectors: the ones in use plus the current and next academic year. */
export async function knownAcademicYears(): Promise<string[]> {
  const [sessions, allocations] = await Promise.all([
    prisma.attendanceSession.findMany({ distinct: ["academicYear"], select: { academicYear: true } }),
    prisma.subjectAllocation.findMany({ distinct: ["academicYear"], select: { academicYear: true } }),
  ]);
  const now = new Date();
  const start = now.getUTCMonth() >= 5 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const label = (y: number) => `${y}-${String(y + 1).slice(2)}`;
  return [...new Set([label(start), label(start + 1), ...sessions.map((s) => s.academicYear), ...allocations.map((a) => a.academicYear)])].sort().reverse();
}

/** Structure, subjects with their offerings and academic years for the context pickers; `scope` limits departments. */
export async function loadSelectorOptions(scope: string[] | undefined, assignments: AssignmentView[], unrestricted: boolean, extraYears: string[] = []): Promise<AttendanceOptions> {
  const [structure, subjects, academicYears] = await Promise.all([
    loadStructure({ includeInactive: false, departmentIds: scope }),
    prisma.subject.findMany({
      where: { isActive: true, offerings: { some: { status: "ACTIVE", ...(scope ? { departmentId: { in: scope } } : {}) } } },
      select: { id: true, code: true, name: true, offerings: { where: { status: "ACTIVE", ...(scope ? { departmentId: { in: scope } } : {}) }, select: { departmentId: true, semester: true, programId: true, admissionYear: true, sectionId: true, academicYear: true } } },
      orderBy: { code: "asc" },
      take: 2000,
    }),
    knownAcademicYears(),
  ]);
  return { structure, subjects, assignments, unrestricted, academicYears: [...new Set([...academicYears, ...extraYears])].sort().reverse() };
}

/** Selector data for the attendance-entry screens: structure, subjects and the actor's assignments. */
export async function getAttendanceOptions(actor: Actor): Promise<AttendanceOptions> {
  await authorizeAttendance(actor, "VIEW", "attendance:write", {});
  const unrestricted = hasUnrestrictedWrite(actor);
  const assignments = unrestricted ? [] : await listAssignments(actor, { facultyId: actor.userId });
  return loadSelectorOptions(departmentScope(actor, "attendance:write"), assignments, unrestricted);
}

export interface AssignmentFilter {
  facultyId?: string;
  academicYear?: string;
  programId?: string;
  sectionId?: string;
  subjectId?: string;
  /** Matches subjects with an active offering in this semester in the section's department. */
  semester?: number;
}

/**
 * The assignment query shared by attendance (an actor's own assignments) and Subject Management (all assignments in
 * scope). Callers authorize; `scope` is the department list they may see, or undefined for all.
 */
export async function queryAssignments(scope: string[] | undefined, filter: AssignmentFilter = {}): Promise<AssignmentView[]> {
  const rows = await prisma.facultySubjectAssignment.findMany({
    where: {
      ...(filter.facultyId ? { facultyId: filter.facultyId } : {}),
      ...(filter.academicYear ? { academicYear: filter.academicYear } : {}),
      ...(filter.subjectId ? { subjectId: filter.subjectId } : {}),
      ...(filter.sectionId ? { sectionId: filter.sectionId } : {}),
      ...(filter.semester ? { subject: { offerings: { some: { semester: filter.semester, status: "ACTIVE" } } } } : {}),
      section: { ...(filter.programId ? { programId: filter.programId } : {}), ...(scope ? { program: { departmentId: { in: scope } } } : {}) },
    },
    include: { subject: { select: { code: true, name: true } }, section: { select: { name: true, admissionYear: true, program: { select: { name: true } } } } },
    orderBy: [{ academicYear: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.facultyId))] } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u.name]));
  return rows.map((r) => ({
    id: r.id,
    facultyId: r.facultyId,
    facultyName: names.get(r.facultyId) ?? "Unknown user",
    subjectId: r.subjectId,
    subjectCode: r.subject.code,
    subjectName: r.subject.name,
    sectionId: r.sectionId,
    sectionName: r.section.name,
    programName: r.section.program.name,
    admissionYear: r.section.admissionYear,
    academicYear: r.academicYear,
  }));
}

/** The actor's own assignments, for the attendance screens. Management of assignments lives in Subject Management. */
export async function listAssignments(actor: Actor, filter: { facultyId?: string } = {}): Promise<AssignmentView[]> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  return queryAssignments(departmentScope(actor, "attendance:read"), filter);
}

/** Validates subject, section and semester agree with each other and are usable. Returns the department. */
export async function resolveSessionContext(
  db: Prisma.TransactionClient | typeof prisma,
  input: { subjectId: string; sectionId: string; semester?: number; academicYear?: string },
): Promise<{ departmentId: string }> {
  const [subject, section] = await Promise.all([
    db.subject.findUnique({ where: { id: input.subjectId }, select: { isActive: true, code: true } }),
    db.section.findUnique({ where: { id: input.sectionId }, select: { programId: true, admissionYear: true, isActive: true, program: { select: { departmentId: true, isActive: true } } } }),
  ]);
  if (!subject) throw AppError.validation("Subject not found");
  if (!section) throw AppError.validation("Section not found");
  const departmentId = section.program.departmentId;
  const offerings = await findApplicableOfferings(db, { ...input, departmentId, programId: section.programId, admissionYear: section.admissionYear });
  if (!offerings.length) {
    throw AppError.validation(`${subject.code} has no active offering for this department${input.semester ? ` in semester ${input.semester}` : ""} and section. Add one under Subject Management > Offerings`);
  }
  if (!subject.isActive) throw AppError.validation("This subject is inactive");
  if (!section.isActive || !section.program.isActive) throw AppError.validation("This section is inactive and cannot receive new attendance");
  if (input.semester !== undefined) await assertSemesterConfigured(db, departmentId, input.semester);
  return { departmentId };
}

/** Select an existing session or create it. Creating twice for the same subject, section, date and slot returns the same session. */
export async function createSession(actor: Actor, input: SessionInput): Promise<SessionView> {
  assertNotFuture(input.date);
  const { departmentId } = await resolveSessionContext(prisma, input);
  await authorizeSessionWrite(actor, "CREATE", { subjectId: input.subjectId, departmentId, sectionId: input.sectionId, academicYear: input.academicYear });
  if (isTeacherOnly(actor)) await assertOwnScheduledClass(actor, { subjectId: input.subjectId, sectionId: input.sectionId, date: input.date, slot: input.slot }, MAX_SLOT);

  const where = { subjectId_sectionId_sessionDate_slot: { subjectId: input.subjectId, sectionId: input.sectionId, sessionDate: toDate(input.date), slot: input.slot } };
  const existing = await prisma.attendanceSession.findUnique({ where, select: sessionSelect });
  if (existing) return toSessionView(existing);

  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.attendanceSession.create({
        data: {
          subjectId: input.subjectId,
          sectionId: input.sectionId,
          semester: input.semester,
          academicYear: input.academicYear,
          sessionDate: toDate(input.date),
          slot: input.slot,
          topic: input.topic || null,
          createdById: actor.userId,
        },
        select: sessionSelect,
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "ATTENDANCE_SESSION_CREATED",
        targetType: "ATTENDANCE",
        targetId: created.id,
        targetLabel: `${created.subject.code} ${input.date} #${input.slot}`,
        summary: `Created attendance session for ${created.subject.code}, ${sectionTitle(created.section)}, ${input.date}`,
        changes: { ...input },
      });
      return toSessionView(created);
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const again = await prisma.attendanceSession.findUnique({ where, select: sessionSelect });
      if (again) return toSessionView(again);
    }
    throw err;
  }
}

export async function listSessions(actor: Actor, query: SessionListQuery): Promise<{ items: SessionView[]; total: number; page: number; pageSize: number }> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const scope = departmentScope(actor, "attendance:read");
  const assigned = isTeacherOnly(actor) ? await prisma.facultySubjectAssignment.findMany({ where: { facultyId: actor.userId }, select: { subjectId: true, sectionId: true, academicYear: true } }) : null;
  const where: Prisma.AttendanceSessionWhereInput = {
    ...(scope ? { section: { program: { departmentId: { in: scope } } } } : {}),
    ...(assigned ? { OR: assigned.length ? assigned : [{ id: "00000000-0000-0000-0000-000000000000" }] } : {}),
    ...(query.subjectId ? { subjectId: query.subjectId } : {}),
    ...(query.sectionId ? { sectionId: query.sectionId } : {}),
    ...(query.semester ? { semester: query.semester } : {}),
    ...(query.academicYear ? { academicYear: query.academicYear } : {}),
    ...(query.status ? { status: query.status } : {}),
  };
  const [total, rows] = await Promise.all([
    prisma.attendanceSession.count({ where }),
    prisma.attendanceSession.findMany({
      where,
      select: sessionSelect,
      orderBy: [{ sessionDate: "desc" }, { slot: "desc" }],
      skip: (query.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
    }),
  ]);
  return { items: rows.map(toSessionView), total, page: query.page, pageSize: PAGE_SIZE };
}

async function loadSession(id: string) {
  const row = await prisma.attendanceSession.findUnique({ where: { id }, select: sessionSelect });
  if (!row) throw AppError.notFound("Attendance session not found");
  return row;
}

/** Students on the session's roster: active in the section and allocated the subject for the semester. */
export async function loadRoster(
  session: { id: string | null; sectionId: string; subjectId: string; semester: number },
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<RosterEntry[]> {
  const records = session.id ? await db.attendanceRecord.findMany({ where: { sessionId: session.id }, select: { studentId: true, status: true } }) : [];
  const recorded = new Map(records.map((r) => [r.studentId, r.status]));
  const students = await db.studentProfile.findMany({
    where: {
      OR: [
        { sectionId: session.sectionId, academicStatus: "ACTIVE", allocations: { some: { subjectId: session.subjectId, semester: session.semester } } },
        { userId: { in: [...recorded.keys()] } },
      ],
    },
    select: { userId: true, user: { select: { name: true, profile: { select: { institutionalId: true } } } } },
  });
  return students
    .map((s) => ({ studentId: s.userId, name: s.user.name, institutionalId: s.user.profile?.institutionalId ?? null, status: recorded.get(s.userId) ?? null }))
    .sort((a, b) => (a.institutionalId ?? a.name).localeCompare(b.institutionalId ?? b.name));
}

export async function getSessionDetail(actor: Actor, id: string): Promise<SessionDetail> {
  const row = await loadSession(id);
  await authorizeAttendance(actor, "VIEW", "attendance:read", { departmentId: row.section.program.departmentId });
  if (isTeacherOnly(actor)) await assertAssigned(actor, { subjectId: row.subjectId, sectionId: row.sectionId, academicYear: row.academicYear });
  const scope = { subjectId: row.subjectId, departmentId: row.section.program.departmentId, sectionId: row.sectionId, academicYear: row.academicYear };
  const can = async (action: "CREATE" | "EDIT") => {
    try {
      await authorizeSessionWrite(actor, action, scope);
      return true;
    } catch {
      return false;
    }
  };
  const [roster, corrections, canMark, canCorrect] = await Promise.all([
    loadRoster(row),
    prisma.attendanceCorrection.findMany({ where: { sessionId: id }, orderBy: { createdAt: "desc" }, include: { student: { select: { user: { select: { name: true } } } } } }),
    can("CREATE"),
    can("EDIT"),
  ]);
  return {
    session: toSessionView(row),
    roster,
    corrections: corrections.map(
      (c): CorrectionView => ({
        id: c.id,
        studentId: c.studentId,
        studentName: c.student.user.name,
        fromStatus: c.fromStatus,
        toStatus: c.toStatus,
        reason: c.reason,
        correctedBy: c.correctedBy,
        createdAt: c.createdAt,
      }),
    ),
    canMark,
    canCorrect,
  };
}

async function writeMarks(tx: Prisma.TransactionClient, row: SessionRow, marks: MarkInput["marks"], actorId: string) {
  const roster = await loadRoster(row, tx);
  const allowed = new Set(roster.map((r) => r.studentId));
  const unknown = marks.filter((m) => !allowed.has(m.studentId));
  if (unknown.length) throw AppError.validation(`${unknown.length} student(s) are not on this session's roster`);
  const seen = new Set<string>();
  for (const m of marks) {
    if (seen.has(m.studentId)) throw AppError.validation("A student appears more than once");
    seen.add(m.studentId);
  }
  for (const m of marks) {
    await tx.attendanceRecord.upsert({
      where: { sessionId_studentId: { sessionId: row.id, studentId: m.studentId } },
      create: { sessionId: row.id, studentId: m.studentId, status: m.status, markedById: actorId },
      update: { status: m.status, updatedById: actorId },
    });
  }
  return roster;
}

function assertOpen(row: SessionRow) {
  if (row.status !== "OPEN") throw AppError.conflict("This session is already submitted. Use a correction to change a record.");
}

/** Saves marks without submitting. The session stays open and is not counted as conducted. */
export async function saveDraftMarks(actor: Actor, id: string, input: MarkInput): Promise<SessionView> {
  const row = await loadSession(id);
  await authorizeSessionWrite(actor, "CREATE", { subjectId: row.subjectId, departmentId: row.section.program.departmentId, sectionId: row.sectionId, academicYear: row.academicYear });
  assertOpen(row);
  await prisma.$transaction((tx) => writeMarks(tx, row, input.marks, actor.userId));
  return toSessionView(await loadSession(id));
}

/** Submits the session: every student on the roster must have a status. From now on it counts as conducted. */
export async function submitSession(actor: Actor, id: string, input: MarkInput): Promise<SessionView> {
  const row = await loadSession(id);
  await authorizeSessionWrite(actor, "CREATE", { subjectId: row.subjectId, departmentId: row.section.program.departmentId, sectionId: row.sectionId, academicYear: row.academicYear });
  assertOpen(row);
  await prisma.$transaction(async (tx) => {
    const roster = await writeMarks(tx, row, input.marks, actor.userId);
    if (roster.length === 0) throw AppError.validation("This session has no students. Allocate the subject to students in this section first.");
    const saved = await tx.attendanceRecord.findMany({ where: { sessionId: id }, select: { studentId: true, status: true } });
    const missing = roster.filter((r) => !saved.some((s) => s.studentId === r.studentId));
    if (missing.length) throw AppError.validation(`Mark every student before submitting. ${missing.length} still unmarked.`);
    const claimed = await tx.attendanceSession.updateMany({ where: { id, status: "OPEN" }, data: { status: "SUBMITTED", submittedAt: new Date(), submittedById: actor.userId } });
    if (claimed.count === 0) throw AppError.conflict("This session was already submitted");
    const counts = Object.fromEntries(["PRESENT", "LATE", "ABSENT", "EXCUSED"].map((s) => [s, saved.filter((r) => r.status === s).length]));
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ATTENDANCE_SUBMITTED",
      targetType: "ATTENDANCE",
      targetId: id,
      targetLabel: `${row.subject.code} ${isoDate(row.sessionDate)} #${row.slot}`,
      summary: `Submitted attendance for ${row.subject.code}, ${sectionTitle(row.section)}, ${isoDate(row.sessionDate)} (${saved.length} students)`,
      changes: counts,
    });
  });
  return toSessionView(await loadSession(id));
}

/** One recorded change to a submitted session, inside the caller's transaction. */
export async function applyCorrection(tx: Prisma.TransactionClient, actor: Actor, row: SessionRow, input: CorrectionInput): Promise<CorrectionView> {
  const id = row.id;
  const roster = await loadRoster(row, tx);
  if (!roster.some((r) => r.studentId === input.studentId)) throw AppError.validation("This student is not on the session's roster");
  const current = await tx.attendanceRecord.findUnique({ where: { sessionId_studentId: { sessionId: id, studentId: input.studentId } } });
  if (current?.status === input.status) throw AppError.validation("The record already has this status");
  if (current) await tx.attendanceRecord.update({ where: { id: current.id }, data: { status: input.status, updatedById: actor.userId } });
  else await tx.attendanceRecord.create({ data: { sessionId: id, studentId: input.studentId, status: input.status, markedById: actor.userId } });
  const correction = await tx.attendanceCorrection.create({
    data: { sessionId: id, studentId: input.studentId, fromStatus: current?.status ?? null, toStatus: input.status, reason: input.reason, correctedById: actor.userId, correctedBy: actorLabel(actor) },
    include: { student: { select: { user: { select: { name: true } } } } },
  });
  await recordAudit(tx, {
    actor: auditActor(actor),
    action: "ATTENDANCE_CORRECTED",
    targetType: "ATTENDANCE",
    targetId: id,
    targetLabel: `${row.subject.code} ${isoDate(row.sessionDate)} #${row.slot}`,
    summary: `Corrected attendance of ${correction.student.user.name} from ${current?.status ?? "none"} to ${input.status}`,
    changes: { studentId: input.studentId, from: current?.status ?? null, to: input.status, reason: input.reason },
  });
  return {
    id: correction.id,
    studentId: correction.studentId,
    studentName: correction.student.user.name,
    fromStatus: correction.fromStatus as AttendanceStatusValue | null,
    toStatus: correction.toStatus,
    reason: correction.reason,
    correctedBy: correction.correctedBy,
    createdAt: correction.createdAt,
  };
}

/** Changes one record of a submitted session. The previous status stays in the correction history. */
export async function correctRecord(actor: Actor, id: string, input: CorrectionInput): Promise<CorrectionView> {
  const row = await loadSession(id);
  await authorizeSessionWrite(actor, "EDIT", { subjectId: row.subjectId, departmentId: row.section.program.departmentId, sectionId: row.sectionId, academicYear: row.academicYear });
  if (row.status !== "SUBMITTED") throw AppError.conflict("Only submitted attendance can be corrected. Edit an open session directly.");
  return prisma.$transaction((tx) => applyCorrection(tx, actor, row, input));
}
