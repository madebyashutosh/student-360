import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit";
import type { AssignmentInput, ThresholdInput } from "./schemas";
import { auditActor, actorLabel, authorizeAttendance, departmentScope, hasUnrestrictedWrite } from "./scope";
import { loadSelectorOptions, queryAssignments, resolveSessionContext, type AssignmentFilter } from "./sessions";
import { toNumber, type AssignmentView, type ThresholdLevel, type ThresholdView } from "./shared";
import { sectionTitle } from "@/modules/institution/shared";
import { authorizeSubjects } from "@/modules/subjects";
import type { AttendanceOptions } from "./shared";

const thresholdInclude = {
  department: { select: { name: true } },
  program: { select: { name: true, department: { select: { name: true } } } },
  subject: { select: { code: true, name: true } },
} satisfies Prisma.AttendanceThresholdInclude;

type ThresholdRow = Prisma.AttendanceThresholdGetPayload<{ include: typeof thresholdInclude }>;

function scopeLabel(t: ThresholdRow): string {
  switch (t.level) {
    case "INSTITUTION":
      return "Whole institution";
    case "DEPARTMENT":
      return t.department?.name ?? "Department";
    case "PROGRAM":
      return t.program ? `${t.program.department.name} · ${t.program.name}${t.admissionYear ? ` · ${t.admissionYear}` : ""}` : "Program";
    case "SUBJECT":
      return t.subject ? `${t.subject.code} · ${t.subject.name}` : "Subject";
  }
}

const toThresholdView = (t: ThresholdRow): ThresholdView => ({
  id: t.id,
  level: t.level,
  scopeLabel: scopeLabel(t),
  departmentId: t.departmentId,
  programId: t.programId,
  admissionYear: t.admissionYear,
  subjectId: t.subjectId,
  minPercent: toNumber(t.minPercent),
  effectiveFrom: t.effectiveFrom,
  effectiveTo: t.effectiveTo,
  createdBy: t.createdBy,
  note: t.note,
});

/** Thresholds the actor can see: institution-wide ones plus those inside their departments. */
export async function listThresholds(actor: Actor, opts: { history?: boolean } = {}): Promise<ThresholdView[]> {
  await authorizeAttendance(actor, "VIEW", "attendance:read", {});
  const scope = departmentScope(actor, "attendance:read");
  const rows = await prisma.attendanceThreshold.findMany({
    where: {
      ...(opts.history ? {} : { effectiveTo: null }),
      ...(scope
        ? { OR: [{ level: "INSTITUTION" }, { departmentId: { in: scope } }, { program: { departmentId: { in: scope } } }, { subject: { departmentId: { in: scope } } }] }
        : {}),
    },
    include: thresholdInclude,
    orderBy: [{ effectiveFrom: "desc" }],
    take: 500,
  });
  const order: ThresholdLevel[] = ["INSTITUTION", "DEPARTMENT", "PROGRAM", "SUBJECT"];
  return rows.map(toThresholdView).sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level) || b.effectiveFrom.getTime() - a.effectiveFrom.getTime());
}

async function authorizeThresholdScope(actor: Actor, input: Pick<ThresholdInput, "level" | "departmentId" | "programId" | "subjectId">) {
  await authorizeAttendance(actor, "MANAGE", "attendance:write", {});
  if (input.level === "INSTITUTION") {
    if (!hasUnrestrictedWrite(actor)) throw AppError.forbidden("Only administrators can set the institution-wide threshold");
    return;
  }
  let departmentId: string | undefined;
  if (input.level === "DEPARTMENT") departmentId = input.departmentId;
  if (input.level === "PROGRAM") {
    const program = await prisma.program.findUnique({ where: { id: input.programId }, select: { departmentId: true } });
    if (!program) throw AppError.validation("Program not found");
    departmentId = program.departmentId;
  }
  if (input.level === "SUBJECT") {
    const offered = await prisma.subjectOffering.findMany({ where: { subjectId: input.subjectId, status: "ACTIVE" }, select: { departmentId: true } });
    if (!offered.length) throw AppError.validation("Subject has no active offering");
    // A subject offered across departments may be configured by a manager of any department offering it.
    const scoped = departmentScope(actor, "attendance:write");
    departmentId = offered.find((o) => !scoped || scoped.includes(o.departmentId))?.departmentId ?? offered[0].departmentId;
  }
  if (input.level === "DEPARTMENT" && departmentId) {
    const dept = await prisma.department.findUnique({ where: { id: departmentId }, select: { id: true } });
    if (!dept) throw AppError.validation("Department not found");
  }
  const scope = departmentScope(actor, "attendance:write");
  if (scope && (!departmentId || !scope.includes(departmentId))) throw AppError.forbidden();
}

const sameScope = (input: ThresholdInput): Prisma.AttendanceThresholdWhereInput => ({
  level: input.level,
  departmentId: input.level === "DEPARTMENT" ? input.departmentId : null,
  programId: input.level === "PROGRAM" ? input.programId : null,
  admissionYear: input.level === "PROGRAM" ? (input.admissionYear ?? null) : null,
  subjectId: input.level === "SUBJECT" ? input.subjectId : null,
  effectiveTo: null,
});

/**
 * Sets the minimum percentage for a scope. The previous value is closed (not overwritten), so
 * earlier eligibility decisions can still be explained. Applies from now on; it never edits attendance.
 */
export async function saveThreshold(actor: Actor, input: ThresholdInput): Promise<ThresholdView> {
  await authorizeThresholdScope(actor, input);
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    const current = await tx.attendanceThreshold.findFirst({ where: sameScope(input), include: thresholdInclude });
    if (current && toNumber(current.minPercent) === input.minPercent) throw AppError.conflict("This scope already has that threshold");
    if (current) await tx.attendanceThreshold.update({ where: { id: current.id }, data: { effectiveTo: now } });
    const created = await tx.attendanceThreshold.create({
      data: {
        level: input.level,
        departmentId: input.level === "DEPARTMENT" ? input.departmentId : null,
        programId: input.level === "PROGRAM" ? input.programId : null,
        admissionYear: input.level === "PROGRAM" ? (input.admissionYear ?? null) : null,
        subjectId: input.level === "SUBJECT" ? input.subjectId : null,
        minPercent: input.minPercent,
        effectiveFrom: now,
        createdById: actor.userId,
        createdBy: actorLabel(actor),
        note: input.note || null,
      },
      include: thresholdInclude,
    });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ATTENDANCE_THRESHOLD_SAVED",
      targetType: "ATTENDANCE",
      targetId: created.id,
      targetLabel: scopeLabel(created),
      summary: `${current ? "Changed" : "Set"} attendance threshold for ${scopeLabel(created)} to ${input.minPercent}%`,
      changes: { level: input.level, from: current ? toNumber(current.minPercent) : null, to: input.minPercent, note: input.note ?? null },
    });
    return toThresholdView(created);
  });
}

/** Stops a threshold applying. Students then fall back to the next broader scope, or "not evaluated" if none. */
export async function removeThreshold(actor: Actor, id: string): Promise<void> {
  const row = await prisma.attendanceThreshold.findUnique({ where: { id }, include: thresholdInclude });
  if (!row || row.effectiveTo) throw AppError.notFound("Threshold not found");
  await authorizeThresholdScope(actor, { level: row.level, departmentId: row.departmentId ?? undefined, programId: row.programId ?? undefined, subjectId: row.subjectId ?? undefined });
  await prisma.$transaction(async (tx) => {
    const closed = await tx.attendanceThreshold.updateMany({ where: { id, effectiveTo: null }, data: { effectiveTo: new Date() } });
    if (closed.count === 0) throw AppError.notFound("Threshold not found");
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ATTENDANCE_THRESHOLD_SAVED",
      targetType: "ATTENDANCE",
      targetId: id,
      targetLabel: scopeLabel(row),
      summary: `Removed attendance threshold for ${scopeLabel(row)} (was ${toNumber(row.minPercent)}%)`,
      changes: { level: row.level, from: toNumber(row.minPercent), to: null },
    });
  });
}

// Faculty assignments are managed from Subject Management: the Manage action of that module plus a schedule grant
// for the department. Attendance permissions do not reach them; attendance only reads the rows (scope.ts).
const SCHEDULE = "schedule:write";

export async function assignFaculty(actor: Actor, input: AssignmentInput): Promise<AssignmentView> {
  const { departmentId } = await resolveSessionContext(prisma, input);
  await authorizeSubjects(actor, "MANAGE", SCHEDULE, { departmentId });

  const faculty = await prisma.user.findUnique({
    where: { id: input.facultyId },
    select: { name: true, roles: { select: { role: true } }, profile: { select: { status: true, departmentId: true } } },
  });
  if (!faculty || !faculty.roles.some((r) => r.role === "FACULTY") || faculty.profile?.status !== "ACTIVE") {
    throw AppError.validation("Choose an active user with the Faculty role");
  }
  if (faculty.profile.departmentId !== departmentId) throw AppError.validation("The faculty member belongs to a different department than the subject");

  try {
    const created = await prisma.$transaction(async (tx) => {
      const row = await tx.facultySubjectAssignment.create({
        data: { ...input, createdById: actor.userId },
        include: { subject: { select: { code: true } }, section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } } },
      });
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: "ATTENDANCE_ASSIGNMENT_SAVED",
        targetType: "ATTENDANCE",
        targetId: row.id,
        targetLabel: `${faculty.name} · ${row.subject.code}`,
        summary: `Assigned ${faculty.name} to ${row.subject.code}, ${sectionTitle(row.section)}, ${input.academicYear}`,
        changes: { ...input },
      });
      return row;
    });
    return (await queryAssignments(departmentScope(actor, SCHEDULE), { facultyId: input.facultyId })).find((a) => a.id === created.id) as AssignmentView;
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") throw AppError.conflict("This faculty member is already assigned to that subject and section");
    throw err;
  }
}

export async function removeAssignment(actor: Actor, id: string): Promise<void> {
  const row = await prisma.facultySubjectAssignment.findUnique({
    where: { id },
    include: { subject: { select: { code: true } }, section: { select: { name: true, admissionYear: true, program: { select: { code: true, departmentId: true } } } } },
  });
  if (!row) throw AppError.notFound("Assignment not found");
  await authorizeSubjects(actor, "MANAGE", SCHEDULE, { departmentId: row.section.program.departmentId });
  await prisma.$transaction(async (tx) => {
    await tx.facultySubjectAssignment.delete({ where: { id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ATTENDANCE_ASSIGNMENT_REMOVED",
      targetType: "ATTENDANCE",
      targetId: id,
      targetLabel: row.subject.code,
      summary: `Removed faculty assignment for ${row.subject.code}, ${sectionTitle(row.section)}, ${row.academicYear}`,
      changes: { facultyId: row.facultyId, subjectId: row.subjectId, sectionId: row.sectionId, academicYear: row.academicYear },
    });
  });
}

/** Assignments the actor may manage, optionally filtered. */
export async function listManagedAssignments(actor: Actor, filter: AssignmentFilter = {}): Promise<AssignmentView[]> {
  await authorizeSubjects(actor, "MANAGE", SCHEDULE);
  return queryAssignments(departmentScope(actor, SCHEDULE), filter);
}

/** Pickers for the assignment form: structure and subjects in the actor's departments, plus every year already in use. */
export async function getAssignmentOptions(actor: Actor): Promise<AttendanceOptions> {
  await authorizeSubjects(actor, "MANAGE", SCHEDULE);
  const years = await prisma.facultySubjectAssignment.findMany({ distinct: ["academicYear"], select: { academicYear: true } });
  return loadSelectorOptions(departmentScope(actor, SCHEDULE), [], true, years.map((y) => y.academicYear));
}

/** Active faculty users the actor may assign: those in departments they can schedule for. */
export async function listFaculty(actor: Actor): Promise<{ id: string; name: string; departmentId: string | null }[]> {
  await authorizeSubjects(actor, "MANAGE", SCHEDULE);
  const scope = departmentScope(actor, SCHEDULE);
  const users = await prisma.user.findMany({
    where: { roles: { some: { role: "FACULTY" } }, profile: { status: "ACTIVE", ...(scope ? { departmentId: { in: scope } } : {}) } },
    select: { id: true, name: true, profile: { select: { departmentId: true } } },
    orderBy: { name: "asc" },
    take: 500,
  });
  return users.map((u) => ({ id: u.id, name: u.name, departmentId: u.profile?.departmentId ?? null }));
}
