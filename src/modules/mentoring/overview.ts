import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { canAccessModule } from "@/modules/access";
import { recordAudit } from "@/modules/audit/record";
import { getAssignmentHistory } from "./assignments";
import { toFollowUpViews } from "./followups";
import { toInterventionViews } from "./interventions";
import type { DashboardFilter, MyStudentsQuery } from "./schemas";
import { toSessionViews } from "./sessions";
import {
  and,
  auditActor,
  authorizeMentoring,
  authorizeMentoringList,
  canSeeConfidential,
  clampPage,
  holdsPermission,
  pageOf,
  studentRefSelect,
  studentSearch,
  studentWhere,
  toStudentRef,
} from "./scope";
import {
  ACTIVE_INTERVENTION_STATUSES,
  CATEGORY_LABELS,
  FOLLOW_UP_STATE_LABELS,
  MEETING_TYPE_LABELS,
  MODULE,
  STATUS_LABELS,
  todayUtc,
  type BreakdownRow,
  type MentoringDashboard,
  type MentoringOptions,
  type MentoringStudentRow,
  type Paged,
  type StudentMentoringView,
  type TimelineItem,
} from "./shared";

const STAFF_ROLES = ["MENTOR", "FACULTY", "HOD_DEAN", "ADMINISTRATOR", "ACADEMIC_COORDINATOR"] as const;
const MAX_ROWS = 5000;

/** Students the actor may read, limited to those still studying with the institution. */
const activeStudents = (scoped: Actor, ...extra: (Prisma.StudentProfileWhereInput | undefined)[]): Prisma.StudentProfileWhereInput =>
  and(studentWhere(scoped), { academicStatus: "ACTIVE" }, ...extra);

const scopeFilters = (f: { departmentId?: string; admissionYear?: number; semester?: number }): Prisma.StudentProfileWhereInput[] => [
  f.departmentId ? { user: { profile: { departmentId: f.departmentId } } } : {},
  f.admissionYear ? { admissionYear: f.admissionYear } : {},
  f.semester ? { semester: f.semester } : {},
];

export async function getMentoringOptions(actor: Actor): Promise<MentoringOptions> {
  const scoped = await authorizeMentoringList(actor);
  const where = activeStudents(scoped);
  const [mentorUsers, load, staff, deptRows, years] = await Promise.all([
    holdsPermission(scoped, "mentoring:assign")
      ? prisma.user.findMany({ where: { roles: { some: { role: "MENTOR" } }, profile: { status: "ACTIVE" } }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 500 })
      : [],
    prisma.mentorAssignment.groupBy({ by: ["mentorId"], where: { endedAt: null }, _count: { _all: true } }),
    prisma.user.findMany({ where: { roles: { some: { role: { in: [...STAFF_ROLES] } } }, profile: { status: "ACTIVE" } }, select: { id: true, name: true }, orderBy: [{ name: "asc" }, { id: "asc" }], take: 500 }),
    prisma.userProfile.findMany({ where: { user: { studentProfile: { is: where } } }, distinct: ["departmentId"], select: { department: { select: { id: true, name: true } } } }),
    prisma.studentProfile.findMany({ where, distinct: ["admissionYear"], select: { admissionYear: true }, take: 100 }),
  ]);
  const counts = new Map(load.map((l) => [l.mentorId, l._count._all]));
  return {
    mentors: mentorUsers.map((m) => ({ ...m, activeStudents: counts.get(m.id) ?? 0 })),
    responsible: staff,
    departments: deptRows.flatMap((r) => (r.department ? [r.department] : [])).sort((a, b) => a.name.localeCompare(b.name)),
    batches: years.map((y) => y.admissionYear).sort((a, b) => b - a),
  };
}

/** A student needs attention when a follow-up is overdue or a high-priority intervention is still open. */
export const needsAttention = (overdueFollowUps: number, highPriorityOpen: number): boolean => overdueFollowUps > 0 || highPriorityOpen > 0;

interface StudentStats {
  sessions: Map<string, { count: number; latest: Date | null }>;
  pending: Map<string, number>;
  overdue: Map<string, number>;
  open: Map<string, number>;
  high: Map<string, number>;
  mentors: Map<string, { id: string; name: string }>;
}

async function statsFor(ids: string[]): Promise<StudentStats> {
  const today = todayUtc();
  const [sessions, pending, overdue, open, high, assignments] = await Promise.all([
    prisma.mentoringSession.groupBy({ by: ["studentId"], where: { studentId: { in: ids } }, _count: { _all: true }, _max: { meetingDate: true } }),
    prisma.followUp.groupBy({ by: ["studentId"], where: { studentId: { in: ids }, status: "PENDING" }, _count: { _all: true } }),
    prisma.followUp.groupBy({ by: ["studentId"], where: { studentId: { in: ids }, status: "PENDING", dueDate: { lt: today } }, _count: { _all: true } }),
    prisma.intervention.groupBy({ by: ["studentId"], where: { studentId: { in: ids }, status: { in: [...ACTIVE_INTERVENTION_STATUSES] } }, _count: { _all: true } }),
    prisma.intervention.groupBy({ by: ["studentId"], where: { studentId: { in: ids }, status: { in: [...ACTIVE_INTERVENTION_STATUSES] }, priority: "HIGH" }, _count: { _all: true } }),
    prisma.mentorAssignment.findMany({ where: { studentId: { in: ids }, endedAt: null }, select: { studentId: true, mentorId: true } }),
  ]);
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(assignments.map((a) => a.mentorId))] } }, select: { id: true, name: true } });
  const names = new Map(users.map((u) => [u.id, u]));
  const counts = (rows: { studentId: string; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.studentId, r._count._all]));
  return {
    sessions: new Map(sessions.map((s) => [s.studentId, { count: s._count._all, latest: s._max.meetingDate }])),
    pending: counts(pending),
    overdue: counts(overdue),
    open: counts(open),
    high: counts(high),
    mentors: new Map(assignments.flatMap((a) => (names.get(a.mentorId) ? [[a.studentId, names.get(a.mentorId)!] as const] : []))),
  };
}

/**
 * Mentor-wise student list: one row per student in the actor's scope with mentoring indicators.
 * A mentor's scope is their assigned students. Indicators come from counts only; no note content is read.
 */
export async function listMentoringStudents(actor: Actor, query: MyStudentsQuery): Promise<Paged<MentoringStudentRow> & { truncated: boolean }> {
  const scoped = await authorizeMentoringList(actor);
  const where = and(
    studentWhere(scoped),
    studentSearch(query.q),
    ...scopeFilters(query),
    query.mentorId ? { mentorAssignments: { some: { mentorId: query.mentorId, endedAt: null } } } : undefined,
  );
  const students = await prisma.studentProfile.findMany({ where, select: studentRefSelect, orderBy: [{ user: { name: "asc" } }, { userId: "asc" }], take: MAX_ROWS + 1 });
  const truncated = students.length > MAX_ROWS;
  const refs = students.slice(0, MAX_ROWS).map(toStudentRef);
  const stats = await statsFor(refs.map((s) => s.id));

  let rows: MentoringStudentRow[] = refs.map((student) => {
    const overdue = stats.overdue.get(student.id) ?? 0;
    const high = stats.high.get(student.id) ?? 0;
    return {
      student,
      mentor: stats.mentors.get(student.id) ?? null,
      sessions: stats.sessions.get(student.id)?.count ?? 0,
      latestSessionOn: stats.sessions.get(student.id)?.latest ?? null,
      pendingFollowUps: stats.pending.get(student.id) ?? 0,
      overdueFollowUps: overdue,
      openInterventions: stats.open.get(student.id) ?? 0,
      highPriorityInterventions: high,
      needsAttention: needsAttention(overdue, high),
    };
  });
  if (query.attention === "needs") rows = rows.filter((r) => r.needsAttention);

  const dir = query.order === "desc" ? -1 : 1;
  const time = (d: Date | null) => d?.getTime() ?? 0;
  const key: Record<MyStudentsQuery["sort"], (r: MentoringStudentRow) => string | number> = {
    name: (r) => r.student.name.toLowerCase(),
    institutionalId: (r) => r.student.institutionalId ?? "",
    latest: (r) => time(r.latestSessionOn),
    followUps: (r) => r.overdueFollowUps * 1000 + r.pendingFollowUps,
    interventions: (r) => r.highPriorityInterventions * 1000 + r.openInterventions,
  };
  const k = key[query.sort];
  rows.sort((a, b) => (k(a) < k(b) ? -dir : k(a) > k(b) ? dir : a.student.name.localeCompare(b.student.name) || a.student.id.localeCompare(b.student.id)));

  const total = rows.length;
  const page = clampPage(total, query.page, query.pageSize);
  return { ...pageOf(rows.slice((page - 1) * query.pageSize, page * query.pageSize), total, page, query.pageSize), truncated };
}

/** Pure grouping used by the dashboard's department and batch tables. */
export function buildBreakdown(
  students: { id: string; key: string; label: string }[],
  withMentor: Set<string>,
  openIntervention: Set<string>,
  overdueFollowUps: Map<string, number>,
): BreakdownRow[] {
  const groups = new Map<string, BreakdownRow>();
  for (const s of students) {
    const row = groups.get(s.key) ?? { key: s.key, label: s.label, students: 0, withMentor: 0, openInterventions: 0, overdueFollowUps: 0 };
    row.students += 1;
    if (withMentor.has(s.id)) row.withMentor += 1;
    if (openIntervention.has(s.id)) row.openInterventions += 1;
    row.overdueFollowUps += overdueFollowUps.get(s.id) ?? 0;
    groups.set(s.key, row);
  }
  return [...groups.values()];
}

export async function getMentoringDashboard(actor: Actor, filter: DashboardFilter): Promise<MentoringDashboard> {
  const scoped = await authorizeMentoringList(actor);
  const today = todayUtc();
  const where = activeStudents(scoped, ...scopeFilters(filter));
  const studentRel: Prisma.StudentProfileWhereInput = where;
  const unrestricted = studentWhere(scoped) === undefined;

  const [students, assigned, sessions, openGroups, pending, overdueGroups, resolved, mentorCount] = await Promise.all([
    prisma.studentProfile.findMany({ where, select: { userId: true, admissionYear: true, user: { select: { profile: { select: { department: { select: { id: true, name: true } } } } } } }, take: MAX_ROWS }),
    prisma.mentorAssignment.findMany({ where: { endedAt: null, student: studentRel }, select: { studentId: true, mentorId: true } }),
    prisma.mentoringSession.count({ where: { student: studentRel } }),
    prisma.intervention.groupBy({ by: ["studentId"], where: { status: { in: [...ACTIVE_INTERVENTION_STATUSES] }, student: studentRel } }),
    prisma.followUp.count({ where: { status: "PENDING", student: studentRel } }),
    prisma.followUp.groupBy({ by: ["studentId"], where: { status: "PENDING", dueDate: { lt: today }, student: studentRel }, _count: { _all: true } }),
    prisma.intervention.count({ where: { status: { in: ["RESOLVED", "CLOSED"] }, student: studentRel } }),
    unrestricted ? prisma.user.count({ where: { roles: { some: { role: "MENTOR" } }, profile: { status: "ACTIVE" } } }) : Promise.resolve(null),
  ]);

  const withMentor = new Set(assigned.map((a) => a.studentId));
  const openSet = new Set(openGroups.map((g) => g.studentId));
  const overdueMap = new Map(overdueGroups.map((g) => [g.studentId, g._count._all]));
  const dept = students.map((s) => ({ id: s.userId, key: s.user.profile?.department?.id ?? "none", label: s.user.profile?.department?.name ?? "No department" }));
  const batch = students.map((s) => ({ id: s.userId, key: String(s.admissionYear), label: `Batch ${s.admissionYear}` }));

  return {
    scopeLabel: unrestricted ? "All students" : scoped.roles.includes("MENTOR") && !scoped.roles.includes("HOD_DEAN") ? "Your assigned students" : "Your department",
    studentsInScope: students.length,
    studentsWithMentor: students.filter((s) => withMentor.has(s.userId)).length,
    studentsWithoutMentor: students.filter((s) => !withMentor.has(s.userId)).length,
    activeMentors: mentorCount ?? new Set(assigned.map((a) => a.mentorId)).size,
    totalSessions: sessions,
    studentsWithOpenInterventions: openSet.size,
    pendingFollowUps: pending,
    overdueFollowUps: overdueGroups.reduce((n, g) => n + g._count._all, 0),
    resolvedInterventions: resolved,
    byDepartment: buildBreakdown(dept, withMentor, openSet, overdueMap).sort((a, b) => a.label.localeCompare(b.label)),
    byBatch: buildBreakdown(batch, withMentor, openSet, overdueMap).sort((a, b) => b.key.localeCompare(a.key)),
  };
}

/**
 * Everything the student profile's Mentoring tab shows. Authorizes against the student, returns confidential
 * notes only to cleared viewers (and audit-logs that), and keeps the timeline free of note content.
 */
export async function getStudentMentoring(actor: Actor, studentId: string): Promise<StudentMentoringView> {
  const { scoped, resource } = await authorizeMentoring(actor, "VIEW", "mentoring:read", studentId);
  const [confidential, canCreate, canManage] = await Promise.all([
    canSeeConfidential(actor, scoped, resource),
    canAccessModule(actor, MODULE, "CREATE"),
    canAccessModule(actor, MODULE, "MANAGE"),
  ]);
  const studentSelect = { student: { select: studentRefSelect } } as const;
  const today = todayUtc();

  const [assignments, sessionRows, sessionCount, interventionRows, allInterventions, followUpRows, overdue] = await Promise.all([
    getAssignmentHistory(studentId),
    prisma.mentoringSession.findMany({ where: { studentId }, include: studentSelect, orderBy: [{ meetingDate: "desc" }, { createdAt: "desc" }], take: 100 }),
    prisma.mentoringSession.count({ where: { studentId } }),
    prisma.intervention.findMany({ where: { studentId, status: { in: [...ACTIVE_INTERVENTION_STATUSES] } }, include: studentSelect, orderBy: [{ priority: "desc" }, { createdAt: "desc" }], take: 50 }),
    prisma.intervention.findMany({ where: { studentId }, select: { id: true, reason: true, category: true }, take: 500 }),
    prisma.followUp.findMany({ where: { studentId }, include: studentSelect, orderBy: [{ dueDate: "desc" }, { id: "asc" }], take: 200 }),
    prisma.followUp.count({ where: { studentId, status: "PENDING", dueDate: { lt: today } } }),
  ]);
  const events = allInterventions.length
    ? await prisma.interventionEvent.findMany({ where: { interventionId: { in: allInterventions.map((i) => i.id) }, type: { in: ["CREATED", "STATUS_CHANGED"] } }, take: 500 })
    : [];

  const [sessions, openInterventions, followUps] = await Promise.all([
    toSessionViews(sessionRows, () => confidential),
    toInterventionViews(interventionRows, () => confidential),
    toFollowUpViews(followUpRows),
  ]);

  if (confidential && (sessions.some((s) => s.confidentialNotes) || openInterventions.some((i) => i.confidentialNotes))) {
    await recordAudit(prisma, { actor: auditActor(actor), action: "MENTORING_CONFIDENTIAL_VIEWED", targetType: "MENTORING", targetId: studentId, targetLabel: sessionRows[0]?.student.user.name, summary: "Confidential mentoring notes viewed on the student profile" });
  }

  const interventionById = new Map(allInterventions.map((i) => [i.id, i]));
  const timeline: TimelineItem[] = [
    ...assignments.flatMap<TimelineItem>((a) => [
      { id: `a-${a.id}`, kind: "ASSIGNED", at: a.assignedAt, title: `Assigned to mentor ${a.mentor.name}`, detail: a.reason, actor: a.assignedBy?.name ?? null },
      ...(a.endedAt ? [{ id: `ae-${a.id}`, kind: "ASSIGNMENT_ENDED" as const, at: a.endedAt, title: `Mentor ${a.mentor.name} no longer assigned`, detail: a.endReason, actor: a.endedBy?.name ?? null }] : []),
    ]),
    ...sessions.map<TimelineItem>((s) => ({ id: `s-${s.id}`, kind: "SESSION", at: s.createdAt, title: `${MEETING_TYPE_LABELS[s.meetingType]} session on ${s.meetingDate.toISOString().slice(0, 10)}`, detail: s.summary.slice(0, 160), actor: s.mentor.name })),
    ...events.map<TimelineItem>((e) => {
      const i = interventionById.get(e.interventionId);
      return e.type === "CREATED"
        ? { id: `i-${e.id}`, kind: "INTERVENTION_OPENED", at: e.createdAt, title: `Intervention opened: ${i ? CATEGORY_LABELS[i.category] : "Support"}`, detail: i?.reason ?? null, actor: null }
        : { id: `i-${e.id}`, kind: "INTERVENTION_STATUS", at: e.createdAt, title: `Intervention ${e.toStatus ? STATUS_LABELS[e.toStatus].toLowerCase() : "updated"}`, detail: i?.reason ?? null, actor: null };
    }),
    ...followUps.flatMap<TimelineItem>((f) => [
      { id: `f-${f.id}`, kind: "FOLLOW_UP_SET", at: f.createdAt, title: `Follow-up scheduled for ${f.dueDate.toISOString().slice(0, 10)}`, detail: f.note, actor: null },
      ...(f.completedAt ? [{ id: `fd-${f.id}`, kind: "FOLLOW_UP_DONE" as const, at: f.completedAt, title: `Follow-up ${FOLLOW_UP_STATE_LABELS[f.state].toLowerCase()}`, detail: null, actor: null }] : []),
    ]),
  ].sort((a, b) => b.at.getTime() - a.at.getTime());

  const current = assignments.find((a) => a.active);
  const latest = sessionRows[0];
  return {
    currentMentor: current ? { ...current.mentor, since: current.assignedAt } : null,
    assignments,
    sessionCount,
    latestSession: latest ? { id: latest.id, meetingDate: latest.meetingDate, meetingType: latest.meetingType, mentor: sessions[0].mentor.name } : null,
    openInterventions,
    upcomingFollowUps: followUps.filter((f) => f.status === "PENDING").sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime()).slice(0, 10),
    overdueFollowUps: overdue,
    timeline,
    sessions,
    confidentialVisible: confidential,
    canWrite: canCreate && can(scoped, "mentoring:write", resource),
    canRefer: canCreate && can(scoped, "mentoring:refer", resource),
    canAssign: canManage && can(scoped, "mentoring:assign", resource),
  };
}
