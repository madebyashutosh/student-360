import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { getEligibilityReport } from "@/modules/attendance";
import { recordAudit } from "@/modules/audit/record";
import { listCalendars, listRooms } from "./calendar";
import {
  classifyHealth,
  DEFAULT_ALERT_CONFIG,
  percent,
  sectionShortfall,
  summarizeProgress,
  weeklySeries,
  type AlertConfigValues,
  type FreeCapacity,
  type ProgressSummary,
  type SessionFact,
  type WeekPoint,
} from "./calc";
import { BusyIndex, enumerateInstances, freeCapacity, sectionRange, type CalendarInput } from "./engine";
import { listHistory } from "./history";
import { loadBusy, loadCalendarRow, loadLectureViews, toCalendarInput, toStudentView, userNames } from "./data";
import type { AlertConfigInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, departmentScope, holdsWide, isFacultyOnly, isStudentOnly, studentPlacement, sectionFilter } from "./scope";
import {
  isoDate,
  todayIso,
  type AttendanceRisk,
  type ChangeView,
  type FilterOptions,
  type LectureFilter,
  type LectureStatusValue,
  type LectureView,
  type OverviewData,
  type SubjectProgress,
} from "./shared";
import { programYear } from "@/modules/institution/shared";

const ATTENDANCE_LOOKUP_LIMIT = 25;

/** Rows the actor may see: students their own section, everyone else their department scope. */
export async function scopedPlanWhere(actor: Actor, filter: LectureFilter): Promise<Prisma.SubjectLecturePlanWhereInput | null> {
  const and: Prisma.SubjectLecturePlanWhereInput[] = [];
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (!placement.sectionId) return null;
    and.push({ sectionId: placement.sectionId });
  } else {
    const scope = departmentScope(actor, "schedule:read");
    if (scope) and.push({ subject: { departmentId: { in: scope } } });
    // Forced from the session: a request parameter can narrow the result but never widen it.
    if (isFacultyOnly(actor)) and.push({ facultyId: actor.userId });
  }
  if (filter.dept) and.push({ subject: { departmentId: filter.dept } });
  return {
    ...sectionFilter(filter),
    ...(filter.semester ? { semester: filter.semester } : {}),
    ...(filter.academicYear ? { academicYear: filter.academicYear } : {}),
    ...(filter.subject ? { subjectId: filter.subject } : {}),
    ...(filter.faculty ? { facultyId: filter.faculty } : {}),
    AND: and,
  };
}

// Alert configuration ---------------------------------------------------------------------------

const toValues = (row: { attentionBehindPercent: unknown; criticalBehindPercent: unknown; criticalCancellations: number; attendanceMarginPercent: unknown }): AlertConfigValues => ({
  attentionBehindPercent: Number(row.attentionBehindPercent),
  criticalBehindPercent: Number(row.criticalBehindPercent),
  criticalCancellations: row.criticalCancellations,
  attendanceMarginPercent: Number(row.attendanceMarginPercent),
});

/** A department's own thresholds, else the institution's, else the starting defaults. */
export async function getAlertConfig(actor: Actor, departmentId?: string | null): Promise<AlertConfigValues & { source: "DEPARTMENT" | "INSTITUTION" | "DEFAULT" }> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const [own, institution] = await Promise.all([
    departmentId ? prisma.academicAlertConfig.findUnique({ where: { departmentId } }) : null,
    prisma.academicAlertConfig.findFirst({ where: { departmentId: null } }),
  ]);
  if (own) return { ...toValues(own), source: "DEPARTMENT" };
  if (institution) return { ...toValues(institution), source: "INSTITUTION" };
  return { ...DEFAULT_ALERT_CONFIG, source: "DEFAULT" };
}

export async function saveAlertConfig(actor: Actor, input: AlertConfigInput): Promise<AlertConfigValues> {
  if (input.departmentId) await authorizeDepartmentWrite(actor, "MANAGE", input.departmentId);
  else {
    await authorizeSchedule(actor, "MANAGE", "schedule:write");
    if (departmentScope(actor, "schedule:write")) throw AppError.forbidden("Only an administrator can change institution-wide thresholds");
  }
  const data = {
    attentionBehindPercent: input.attentionBehindPercent,
    criticalBehindPercent: input.criticalBehindPercent,
    criticalCancellations: input.criticalCancellations,
    attendanceMarginPercent: input.attendanceMarginPercent,
    updatedById: actor.userId,
  };
  await prisma.$transaction(async (tx) => {
    const existing = input.departmentId ? await tx.academicAlertConfig.findUnique({ where: { departmentId: input.departmentId } }) : await tx.academicAlertConfig.findFirst({ where: { departmentId: null } });
    if (existing) await tx.academicAlertConfig.update({ where: { id: existing.id }, data });
    else await tx.academicAlertConfig.create({ data: { ...data, departmentId: input.departmentId ?? null } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "ACADEMIC_ALERT_CONFIG_SAVED",
      targetType: "SCHEDULE",
      targetId: input.departmentId ?? undefined,
      summary: `Saved academic alert thresholds for ${input.departmentId ? "a department" : "the institution"}`,
      changes: { ...data, updatedById: undefined },
    });
  });
  return { attentionBehindPercent: input.attentionBehindPercent, criticalBehindPercent: input.criticalBehindPercent, criticalCancellations: input.criticalCancellations, attendanceMarginPercent: input.attendanceMarginPercent };
}

async function loadConfigs(): Promise<{ byDept: Map<string, AlertConfigValues>; institution: AlertConfigValues }> {
  const rows = await prisma.academicAlertConfig.findMany();
  const byDept = new Map<string, AlertConfigValues>();
  let institution = DEFAULT_ALERT_CONFIG;
  for (const row of rows) {
    if (row.departmentId) byDept.set(row.departmentId, toValues(row));
    else institution = toValues(row);
  }
  return { byDept, institution };
}

// Lecture listing -------------------------------------------------------------------------------

/** Timetable data: scheduled and recorded lectures filtered by the usual dimensions and the viewer's scope. */
export async function listLectures(actor: Actor, filter: LectureFilter): Promise<LectureView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const and: Prisma.LectureSessionWhereInput[] = [];
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (!placement.sectionId) return [];
    and.push({ sectionId: placement.sectionId });
  } else {
    const scope = departmentScope(actor, "schedule:read");
    if (scope) and.push({ subject: { departmentId: { in: scope } } });
    if (isFacultyOnly(actor)) and.push({ facultyId: actor.userId });
  }
  if (filter.dept) and.push({ subject: { departmentId: filter.dept } });
  const where: Prisma.LectureSessionWhereInput = {
    ...(filter.calendarId ? { calendarId: filter.calendarId } : {}),
    ...sectionFilter(filter),
    ...(filter.semester ? { semester: filter.semester } : {}),
    ...(filter.academicYear ? { academicYear: filter.academicYear } : {}),
    ...(filter.subject ? { subjectId: filter.subject } : {}),
    ...(filter.faculty ? { facultyId: filter.faculty } : {}),
    ...(filter.type ? { type: filter.type } : {}),
    ...(filter.kind ? { kind: filter.kind } : {}),
    ...(filter.status ? { status: filter.status } : {}),
    ...(filter.from || filter.to
      ? { date: { ...(filter.from ? { gte: new Date(`${filter.from}T00:00:00Z`) } : {}), ...(filter.to ? { lte: new Date(`${filter.to}T00:00:00Z`) } : {}) } }
      : {}),
    AND: and,
  };
  const views = await loadLectureViews(prisma, where);
  return isStudentOnly(actor) ? views.map(toStudentView) : views;
}

// Progress --------------------------------------------------------------------------------------

async function attendanceRisk(actor: Actor, plan: { subjectId: string; sectionId: string; semester: number; academicYear: string }, margin: number): Promise<AttendanceRisk | null> {
  try {
    const report = await getEligibilityReport(actor, { subject: plan.subjectId, section: plan.sectionId, semester: plan.semester, academicYear: plan.academicYear }, "subject");
    const evaluated = report.rows.filter((r) => r.status !== "NOT_EVALUATED");
    return {
      evaluated: evaluated.length,
      below: evaluated.filter((r) => r.status === "BELOW_THRESHOLD").length,
      approaching: evaluated.filter((r) => r.status === "ELIGIBLE" && r.percent !== null && r.threshold !== null && r.percent - r.threshold <= margin).length,
      threshold: report.rows.find((r) => r.threshold !== null)?.threshold ?? null,
    };
  } catch {
    // The viewer has no attendance access, so no indicator is shown.
    return null;
  }
}

function dateRange(calendars: { start: string; end: string }[]) {
  const starts = calendars.map((c) => c.start).sort();
  const ends = calendars.map((c) => c.end).sort();
  return starts.length ? { start: starts[0], end: ends[ends.length - 1] } : null;
}

export async function getOverview(actor: Actor, filter: LectureFilter): Promise<OverviewData> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const where = await scopedPlanWhere(actor, filter);
  const empty: OverviewData = { totals: { required: 0, scheduled: 0, completed: 0, pending: 0, extraCompleted: 0, cancelled: 0, onTrack: 0, attention: 0, critical: 0, plans: 0 }, subjects: [], weekly: [], recentChanges: [] };
  if (!where) return empty;

  const plans = await prisma.subjectLecturePlan.findMany({
    where,
    include: {
      subject: { select: { code: true, name: true, departmentId: true } },
      section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } },
      sessions: { select: { id: true, type: true, sequence: true }, orderBy: { sequence: "asc" } },
      lectures: { select: { kind: true, type: true, status: true, plannedSessionId: true, date: true, originalDate: true, actualDate: true, id: true, startMinutes: true, endMinutes: true, facultyId: true } },
    },
    orderBy: [{ subject: { code: "asc" } }, { section: { name: "asc" } }],
    take: 300,
  });
  if (!plans.length) return empty;

  const today = todayIso();
  const [names, configs] = await Promise.all([userNames(prisma, plans.map((p) => p.facultyId)), loadConfigs()]);

  // Free capacity per calendar, computed once and filtered per plan.
  const calendarRows = await prisma.semesterCalendar.findMany({
    where: { OR: plans.map((p) => ({ departmentId: p.subject.departmentId, academicYear: p.academicYear, semester: p.semester })) },
    select: { id: true, departmentId: true, academicYear: true, semester: true },
  });
  const calendars = new Map<string, { id: string; input: CalendarInput; start: string; end: string; instancesOf: (sectionId: string) => ReturnType<typeof enumerateInstances>["instances"]; busy: BusyIndex }>();
  for (const c of calendarRows) {
    const row = await loadCalendarRow(prisma, c.id);
    const input = toCalendarInput(row);
    const busy = new BusyIndex(await loadBusy(prisma, { start: input.startDate, end: input.endDate }));
    // Sections with their own weekly calendar have their own opportunities; the rest share the default list.
    const shared = enumerateInstances(input).instances.filter((i) => i.date >= today);
    const own = new Map<string, typeof shared>();
    const instancesOf = (sectionId: string) => {
      if (!input.sectionWeekly?.[sectionId]) return shared;
      let list = own.get(sectionId);
      if (!list) own.set(sectionId, (list = enumerateInstances(input, sectionId).instances.filter((i) => i.date >= today)));
      return list;
    };
    calendars.set(`${c.departmentId}|${c.academicYear}|${c.semester}`, { id: c.id, input, start: input.startDate, end: input.endDate, instancesOf, busy });
  }

  // Progress and capacity are worked out per section first: a section's subjects compete for the same free slots, so
  // shortfall is judged for the section as a whole and then attributed to its plans.
  const prepared = new Map<string, { facts: SessionFact[]; progress: ProgressSummary; cal?: ReturnType<typeof calendars.get> }>();
  for (const plan of plans) {
    const facts: SessionFact[] = plan.lectures.map((l) => ({
      kind: l.kind,
      type: l.type,
      status: l.status as LectureStatusValue,
      plannedSessionId: l.plannedSessionId,
      date: isoDate(l.date),
      originalDate: isoDate(l.originalDate),
      actualDate: l.actualDate ? isoDate(l.actualDate) : null,
    }));
    const cal = calendars.get(`${plan.subject.departmentId}|${plan.academicYear}|${plan.semester}`);
    const window = cal ? sectionRange(cal.input, plan.sectionId) : undefined;
    prepared.set(plan.id, { facts, cal, progress: summarizeProgress(plan.sessions, facts, today, window ? { start: window.startDate, end: window.endDate } : undefined) });
  }
  const shortfalls = new Map<string, number>();
  const groups = new Map<string, typeof plans>();
  for (const plan of plans) {
    const entry = prepared.get(plan.id);
    if (!entry?.cal || entry.progress.total.unscheduled === 0) continue;
    groups.set(`${entry.cal.id}|${plan.sectionId}`, [...(groups.get(`${entry.cal.id}|${plan.sectionId}`) ?? []), plan]);
  }
  for (const group of groups.values()) {
    const { cal } = prepared.get(group[0].id) ?? {};
    if (!cal) continue;
    const sectionId = group[0].sectionId;
    // Capacity counts only the slots inside the section's own semester dates.
    const range = sectionRange(cal.input, sectionId);
    const inside = cal.instancesOf(sectionId).filter((inst) => inst.date >= range.startDate && inst.date <= range.endDate);
    const free = (facultyId?: string): FreeCapacity => freeCapacity(inside, cal.busy, { sectionId, facultyId });
    const needs = group.map((p) => ({ planId: p.id, facultyId: p.facultyId, theory: prepared.get(p.id)?.progress.theory.unscheduled ?? 0, practical: prepared.get(p.id)?.progress.practical.unscheduled ?? 0 }));
    const { byPlan } = sectionShortfall(needs, free(), free);
    for (const [planId, share] of byPlan) shortfalls.set(planId, share);
  }

  const subjects: SubjectProgress[] = [];
  const allFacts: SessionFact[] = [];
  let lookups = 0;
  for (const plan of plans) {
    const { facts, progress } = prepared.get(plan.id) as NonNullable<ReturnType<typeof prepared.get>>;
    allFacts.push(...facts);
    const config = configs.byDept.get(plan.subject.departmentId) ?? configs.institution;
    const shortfall = shortfalls.get(plan.id) ?? 0;
    const health = classifyHealth({ required: progress.total.required, completed: progress.total.completed, expected: progress.total.expected, cancelled: progress.total.cancelled, unscheduled: progress.total.unscheduled, capacityShortfall: shortfall }, config);

    const upcoming = plan.lectures
      .filter((l) => l.status === "SCHEDULED" && isoDate(l.date) >= today)
      .sort((a, b) => a.date.getTime() - b.date.getTime() || a.startMinutes - b.startMinutes)
      .slice(0, 3);
    const upcomingTopics = upcoming.length
      ? await prisma.lectureSession.findMany({ where: { id: { in: upcoming.map((u) => u.id) } }, select: { id: true, topic: true, plannedSession: { select: { topic: true } } } })
      : [];

    const risk = lookups < ATTENDANCE_LOOKUP_LIMIT && progress.total.completed > 0 ? (lookups++, await attendanceRisk(actor, plan, config.attendanceMarginPercent)) : null;

    subjects.push({
      planId: plan.id,
      subjectId: plan.subjectId,
      subjectCode: plan.subject.code,
      subjectName: plan.subject.name,
      departmentId: plan.subject.departmentId,
      programLabel: programYear(plan.section.program.code, plan.section.admissionYear),
      sectionId: plan.sectionId,
      sectionName: plan.section.name,
      semester: plan.semester,
      academicYear: plan.academicYear,
      facultyId: plan.facultyId,
      facultyName: names.get(plan.facultyId) ?? "Unknown faculty",
      progress,
      completionPercent: percent(progress.total.completed, progress.total.required),
      expectedPercent: percent(progress.total.expected, progress.total.required),
      health,
      upcoming: upcoming.map((u) => ({ id: u.id, date: isoDate(u.date), startMinutes: u.startMinutes, type: u.type, topic: upcomingTopics.find((t) => t.id === u.id)?.plannedSession?.topic ?? upcomingTopics.find((t) => t.id === u.id)?.topic ?? null })),
      attendance: risk,
    });
  }

  const totals = subjects.reduce(
    (acc, s) => ({
      required: acc.required + s.progress.total.required,
      scheduled: acc.scheduled + s.progress.total.scheduled,
      completed: acc.completed + s.progress.total.completed,
      pending: acc.pending + s.progress.total.pending,
      extraCompleted: acc.extraCompleted + s.progress.total.extraCompleted,
      cancelled: acc.cancelled + s.progress.total.cancelled,
      onTrack: acc.onTrack + (s.health.status === "ON_TRACK" ? 1 : 0),
      attention: acc.attention + (s.health.status === "ATTENTION" ? 1 : 0),
      critical: acc.critical + (s.health.status === "CRITICAL" ? 1 : 0),
      plans: acc.plans + 1,
    }),
    { required: 0, scheduled: 0, completed: 0, pending: 0, extraCompleted: 0, cancelled: 0, onTrack: 0, attention: 0, critical: 0, plans: 0 },
  );

  const planIds = plans.map((p) => p.id);
  const changeRows = await prisma.lectureChange.findMany({ where: { session: { planId: { in: planIds } } }, select: { action: true, toDate: true } });
  const range = dateRange([...calendars.values()]);
  const weekly: WeekPoint[] = range
    ? weeklySeries(allFacts, changeRows.filter((c) => c.action === "RESCHEDULED" && c.toDate).map((c) => isoDate(c.toDate as Date)), range)
    : [];
  const recentChanges = await listHistory(actor, { planIds }, 12);
  return { totals, subjects, weekly, recentChanges };
}

// Changes / history -------------------------------------------------------------------------------

export async function listChanges(actor: Actor, filter: { planIds?: string[]; lectureId?: string }, take = 50): Promise<ChangeView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  // Change history names staff and reasons; students never see it.
  if (isStudentOnly(actor)) return [];
  const and: Prisma.LectureChangeWhereInput[] = [];
  const scope = departmentScope(actor, "schedule:read");
  if (scope) and.push({ session: { subject: { departmentId: { in: scope } } } });
  if (isFacultyOnly(actor)) and.push({ session: { facultyId: actor.userId } });
  if (filter.planIds) and.push({ session: { planId: { in: filter.planIds } } });
  if (filter.lectureId) and.push({ sessionId: filter.lectureId });
  const rows = await prisma.lectureChange.findMany({
    where: { AND: and },
    include: { session: { select: { type: true, subject: { select: { code: true, name: true } }, section: { select: { name: true } } } } },
    orderBy: { createdAt: "desc" },
    take,
  });
  const names = await userNames(prisma, rows.flatMap((r) => [r.fromFacultyId, r.toFacultyId]));
  const iso = (d: Date | null) => (d ? isoDate(d) : null);
  return rows.map((r) => ({
    id: r.id,
    sessionId: r.sessionId,
    action: r.action,
    subjectCode: r.session.subject.code,
    subjectName: r.session.subject.name,
    sectionName: r.session.section.name,
    type: r.session.type,
    fromDate: iso(r.fromDate),
    fromStart: r.fromStart,
    fromEnd: r.fromEnd,
    fromRoom: r.fromRoom,
    fromStatus: r.fromStatus,
    toDate: iso(r.toDate),
    toStart: r.toStart,
    toEnd: r.toEnd,
    toRoom: r.toRoom,
    toStatus: r.toStatus,
    fromFacultyName: r.fromFacultyId ? (names.get(r.fromFacultyId) ?? null) : null,
    toFacultyName: r.toFacultyId ? (names.get(r.toFacultyId) ?? null) : null,
    reason: r.reason,
    actorLabel: r.actorLabel,
    createdAt: r.createdAt,
  }));
}

// Filter options ----------------------------------------------------------------------------------

export async function getFilterOptions(actor: Actor): Promise<FilterOptions> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const scope = departmentScope(actor, "schedule:read");
  const deptWhere = scope ? { id: { in: scope } } : {};
  const [departments, programs, sections, subjects, faculty, years, rooms, calendars] = await Promise.all([
    prisma.department.findMany({ where: { isActive: true, ...deptWhere }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.program.findMany({ where: { isActive: true, ...(scope ? { departmentId: { in: scope } } : {}) }, select: { id: true, departmentId: true, name: true }, orderBy: { name: "asc" } }),
    prisma.section.findMany({
      where: { isActive: true, program: { isActive: true, ...(scope ? { departmentId: { in: scope } } : {}) } },
      select: { id: true, programId: true, name: true, admissionYear: true, program: { select: { code: true, departmentId: true } } },
      orderBy: [{ program: { code: "asc" } }, { admissionYear: "desc" }, { name: "asc" }],
    }),
    prisma.subject.findMany({ where: { isActive: true, ...(scope ? { departmentId: { in: scope } } : {}) }, select: { id: true, code: true, name: true, departmentId: true, semester: true }, orderBy: { code: "asc" }, take: 1000 }),
    isFacultyOnly(actor)
      ? Promise.resolve([{ id: actor.userId, name: actor.name ?? actor.email ?? "Me" }])
      : holdsWide(actor, "schedule:read")
      ? prisma.user.findMany({ where: { roles: { some: { role: "FACULTY" } }, profile: { status: "ACTIVE", ...(scope ? { departmentId: { in: scope } } : {}) } }, select: { id: true, name: true }, orderBy: { name: "asc" }, take: 500 })
      : Promise.resolve([]),
    prisma.subjectLecturePlan.findMany({ where: scope ? { subject: { departmentId: { in: scope } } } : {}, distinct: ["academicYear"], select: { academicYear: true }, orderBy: { academicYear: "desc" } }),
    listRooms(actor),
    listCalendars(actor),
  ]);
  return {
    departments,
    programs,
    sections: sections.map((s) => ({ id: s.id, programId: s.programId, departmentId: s.program.departmentId, name: s.name, admissionYear: s.admissionYear, label: `Section ${s.name} · ${programYear(s.program.code, s.admissionYear)}` })),
    semesters: [...new Set(subjects.map((s) => s.semester))].sort((a, b) => a - b),
    subjects,
    faculty,
    academicYears: years.map((y) => y.academicYear),
    rooms,
    calendars,
  };
}
