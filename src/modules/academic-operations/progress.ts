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
  mergeProgress,
  percent,
  sectionShortfall,
  type AlertConfigValues,
  type FreeCapacity,
  type ProgressSummary,
  type WeekPoint,
} from "./calc";
import { BusyIndex, diffDays, enumerateInstances, freeCapacity, sectionRange, type CalendarInput } from "./engine";
import { loadPlanProgress, loadWeeklyCounts, weeklyPoints, type PlanWindow } from "./reporting-queries";
import { loadBusy, loadCalendarRow, loadLectureViews, toCalendarInput, toStudentView, userNames } from "./data";
import type { AlertConfigInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule, departmentScope, holdsWide, isFacultyOnly, isStudentOnly, studentPlacement, sectionFilter } from "./scope";
import {
  isoDate,
  todayIso,
  type AttendanceRisk,
  type AttentionItem,
  type FacultyProgress,
  type ChangeView,
  type FilterOptions,
  type LectureFilter,
  type LectureView,
  type OverviewData,
  type SectionProgress,
  type TimetableState,
  type SubjectProgress,
} from "./shared";
import { programYear } from "@/modules/institution/shared";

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
    ...(filter.plan ? { id: filter.plan } : {}),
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

/** Lecture rows the actor may see, narrowed by the usual filters: students their own section, faculty-only users their own classes, others their departments. */
export async function scopedLectureWhere(actor: Actor, filter: LectureFilter): Promise<Prisma.LectureSessionWhereInput | null> {
  const and: Prisma.LectureSessionWhereInput[] = [];
  if (isStudentOnly(actor)) {
    const placement = await studentPlacement(actor.userId);
    if (!placement.sectionId) return null;
    and.push({ sectionId: placement.sectionId });
  } else {
    const scope = departmentScope(actor, "schedule:read");
    if (scope) and.push({ subject: { departmentId: { in: scope } } });
    if (isFacultyOnly(actor)) and.push({ facultyId: actor.userId });
  }
  if (filter.dept) and.push({ subject: { departmentId: filter.dept } });
  return {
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
}

/**
 * Timetable data: scheduled and recorded lectures filtered by the usual dimensions and the viewer's scope. Every matching
 * lecture is returned (callers bound it with a date range), so a large department is never silently cut off.
 */
export async function listLectures(actor: Actor, filter: LectureFilter): Promise<LectureView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  const where = await scopedLectureWhere(actor, filter);
  if (!where) return [];
  const views = await loadLectureViews(prisma, where);
  return isStudentOnly(actor) ? views.map(toStudentView) : views;
}

// Progress --------------------------------------------------------------------------------------

/** Staff-level reports are for people who run or teach the schedule; students see their own timetable only. */
export function assertStaffReport(actor: Actor): void {
  if (isStudentOnly(actor)) throw AppError.forbidden("Academic operations reports are available to staff only");
}

/**
 * Attendance risk for many plans at once: one eligibility report per department, year and semester instead of one per
 * plan. Rows are matched to a plan by subject, program, admission year and section name. A viewer without attendance
 * access gets no indicator. `truncated` reports when the attendance report itself was cut off.
 */
async function attendanceRiskByPlan(
  actor: Actor,
  plans: { id: string; subjectId: string; sectionName: string; admissionYear: number; programName: string; departmentId: string; academicYear: string; semester: number; margin: number }[],
): Promise<{ risks: Map<string, AttendanceRisk>; truncated: boolean }> {
  const risks = new Map<string, AttendanceRisk>();
  let truncated = false;
  const groups = new Map<string, typeof plans>();
  for (const p of plans) groups.set(`${p.departmentId}|${p.academicYear}|${p.semester}`, [...(groups.get(`${p.departmentId}|${p.academicYear}|${p.semester}`) ?? []), p]);
  for (const group of groups.values()) {
    const { departmentId, academicYear, semester } = group[0];
    try {
      const report = await getEligibilityReport(actor, { dept: departmentId, academicYear, semester }, "subject");
      truncated ||= report.truncated;
      const bySubject = new Map<string, typeof report.rows>();
      for (const r of report.rows) if (r.subjectId) bySubject.set(r.subjectId, [...(bySubject.get(r.subjectId) ?? []), r]);
      for (const plan of group) {
        const rows = (bySubject.get(plan.subjectId) ?? []).filter((r) => r.section === plan.sectionName && r.admissionYear === plan.admissionYear && r.program === plan.programName);
        const evaluated = rows.filter((r) => r.status !== "NOT_EVALUATED");
        risks.set(plan.id, {
          evaluated: evaluated.length,
          below: evaluated.filter((r) => r.status === "BELOW_THRESHOLD").length,
          approaching: evaluated.filter((r) => r.status === "ELIGIBLE" && r.percent !== null && r.threshold !== null && r.percent - r.threshold <= plan.margin).length,
          threshold: rows.find((r) => r.threshold !== null)?.threshold ?? null,
        });
      }
    } catch {
      // No attendance access for this viewer: no indicator is shown.
    }
  }
  return { risks, truncated };
}

function dateRange(calendars: { start: string; end: string }[]) {
  const starts = calendars.map((c) => c.start).sort();
  const ends = calendars.map((c) => c.end).sort();
  return starts.length ? { start: starts[0], end: ends[ends.length - 1] } : null;
}

const timetableState = (p: { required: number; unscheduled: number }, shortfall: number): TimetableState => (p.required === 0 ? "NO_PLAN" : shortfall > 0 ? "INSUFFICIENT_CAPACITY" : p.unscheduled > 0 ? "INCOMPLETE" : "COMPLETE");

/**
 * The one calculation behind Overview, Progress and the progress API: every plan in the viewer's scope (no row limit), its
 * required and extra counts, schedule pace, capacity and attendance risk, rolled up by section. Required and extra lectures
 * stay in separate counters throughout. Queries are batched per report, never per plan.
 */
export async function getOverview(actor: Actor, filter: LectureFilter): Promise<OverviewData> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  assertStaffReport(actor);
  const where = await scopedPlanWhere(actor, filter);
  const empty: OverviewData = {
    totals: { required: 0, scheduled: 0, completed: 0, pending: 0, unscheduled: 0, extraScheduled: 0, extraCompleted: 0, cancelled: 0, upcomingClasses: 0, cancelledClasses: 0, notConductedClasses: 0, overdueUnmarked: 0, onTrack: 0, attention: 0, critical: 0, plans: 0 },
    timetable: { sections: 0, complete: 0, incomplete: 0, insufficientCapacity: 0, noPlan: 0 },
    subjects: [],
    sections: [],
    faculty: [],
    attention: [],
    weekly: [],
    attendanceTruncated: false,
  };
  if (!where) return empty;

  // Only the plan rows are read here; every count comes from the aggregate queries in reporting-queries.ts.
  const plans = await prisma.subjectLecturePlan.findMany({
    where,
    select: {
      id: true,
      subjectId: true,
      sectionId: true,
      facultyId: true,
      academicYear: true,
      semester: true,
      subject: { select: { code: true, name: true, departmentId: true } },
      section: { select: { name: true, admissionYear: true, program: { select: { code: true, name: true } } } },
    },
    orderBy: [{ subject: { code: "asc" } }, { section: { name: "asc" } }],
  });

  const today = todayIso();
  const [names, configs] = await Promise.all([userNames(prisma, plans.map((p) => p.facultyId)), loadConfigs()]);

  // Free capacity per calendar, computed once and filtered per plan.
  const calendarRows = plans.length
    ? await prisma.semesterCalendar.findMany({
        where: { OR: [...new Map(plans.map((p) => [`${p.subject.departmentId}|${p.academicYear}|${p.semester}`, { departmentId: p.subject.departmentId, academicYear: p.academicYear, semester: p.semester }])).values()] },
        select: { id: true, departmentId: true, academicYear: true, semester: true },
      })
    : [];
  const calendars = new Map<string, { id: string; input: CalendarInput; start: string; end: string; instancesOf: (sectionId: string) => ReturnType<typeof enumerateInstances>["instances"]; busy: BusyIndex }>();
  for (const c of calendarRows) {
    const row = await loadCalendarRow(prisma, c.id);
    const input = toCalendarInput(row);
    // Bookings are loaded below, and only for the faculty and sections that still have unscheduled lectures.
    const busy = new BusyIndex();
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
  const windows = new Map<string, PlanWindow>();
  const calOf = new Map<string, ReturnType<typeof calendars.get>>();
  for (const plan of plans) {
    const cal = calendars.get(`${plan.subject.departmentId}|${plan.academicYear}|${plan.semester}`);
    calOf.set(plan.id, cal);
    if (cal) {
      const w = sectionRange(cal.input, plan.sectionId);
      windows.set(plan.id, { start: w.startDate, spanDays: Math.max(diffDays(w.startDate, w.endDate), 1) });
    }
  }
  const planIds = plans.map((p) => p.id);
  const progressOf = await loadPlanProgress(prisma, planIds, today, windows);
  const prepared = new Map(plans.map((p) => [p.id, { cal: calOf.get(p.id), progress: progressOf.get(p.id) as ProgressSummary }]));
  const shortfalls = new Map<string, number>();
  const groups = new Map<string, typeof plans>();
  for (const plan of plans) {
    const entry = prepared.get(plan.id);
    if (!entry?.cal || entry.progress.total.unscheduled === 0) continue;
    groups.set(`${entry.cal.id}|${plan.sectionId}`, [...(groups.get(`${entry.cal.id}|${plan.sectionId}`) ?? []), plan]);
  }
  // A clash only matters for the faculty and sections of plans that still have lectures to place, so only their bookings are read.
  const needed = new Map<string, { faculty: Set<string>; sections: Set<string> }>();
  for (const group of groups.values()) {
    const cal = prepared.get(group[0].id)?.cal;
    if (!cal) continue;
    const n = needed.get(cal.id) ?? { faculty: new Set<string>(), sections: new Set<string>() };
    for (const p of group) n.faculty.add(p.facultyId);
    n.sections.add(group[0].sectionId);
    needed.set(cal.id, n);
  }
  for (const cal of calendars.values()) {
    const n = needed.get(cal.id);
    // Capacity counts only slots from today on, so earlier bookings are not read.
    if (n) cal.busy = new BusyIndex(await loadBusy(prisma, { start: today > cal.input.startDate ? today : cal.input.startDate, end: cal.input.endDate }, [], { facultyIds: [...n.faculty], sectionIds: [...n.sections] }));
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

  const { risks, truncated } = await attendanceRiskByPlan(
    actor,
    plans
      .filter((p) => (prepared.get(p.id)?.progress.total.completed ?? 0) > 0)
      .map((p) => ({ id: p.id, subjectId: p.subjectId, sectionName: p.section.name, admissionYear: p.section.admissionYear, programName: p.section.program.name, departmentId: p.subject.departmentId, academicYear: p.academicYear, semester: p.semester, margin: (configs.byDept.get(p.subject.departmentId) ?? configs.institution).attendanceMarginPercent })),
  );

  const subjects: SubjectProgress[] = [];
  for (const plan of plans) {
    const { progress } = prepared.get(plan.id) as NonNullable<ReturnType<typeof prepared.get>>;
    const config = configs.byDept.get(plan.subject.departmentId) ?? configs.institution;
    const shortfall = shortfalls.get(plan.id) ?? 0;
    const health = classifyHealth({ required: progress.total.required, completed: progress.total.completed, expected: progress.total.expected, cancelled: progress.total.cancelled, unscheduled: progress.total.unscheduled, capacityShortfall: shortfall }, config);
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
      attendance: risks.get(plan.id) ?? null,
      capacityShortfall: shortfall,
      timetable: timetableState(progress.total, shortfall),
    });
  }

  // Section roll-up: the same schedule-pace formula applied to the section's summed counts.
  const bySection = new Map<string, SubjectProgress[]>();
  for (const s of subjects) bySection.set(`${s.sectionId}|${s.academicYear}|${s.semester}`, [...(bySection.get(`${s.sectionId}|${s.academicYear}|${s.semester}`) ?? []), s]);
  const sections: SectionProgress[] = [...bySection.values()].map((list) => {
    const progress = mergeProgress(list.map((s) => s.progress));
    const shortfall = list.reduce((n, s) => n + s.capacityShortfall, 0);
    const config = configs.byDept.get(list[0].departmentId) ?? configs.institution;
    const t = progress.total;
    return {
      sectionId: list[0].sectionId,
      sectionName: list[0].sectionName,
      programLabel: list[0].programLabel,
      departmentId: list[0].departmentId,
      academicYear: list[0].academicYear,
      semester: list[0].semester,
      plans: list.length,
      progress,
      completionPercent: percent(t.completed, t.required),
      expectedPercent: percent(t.expected, t.required),
      health: classifyHealth({ required: t.required, completed: t.completed, expected: t.expected, cancelled: t.cancelled, unscheduled: t.unscheduled, capacityShortfall: shortfall }, config),
      timetable: timetableState(t, shortfall),
      capacityShortfall: shortfall,
      attendanceBelow: list.reduce((n, s) => n + (s.attendance?.below ?? 0), 0),
      subjectHealth: { onTrack: list.filter((s) => s.health.status === "ON_TRACK").length, attention: list.filter((s) => s.health.status === "ATTENTION").length, critical: list.filter((s) => s.health.status === "CRITICAL").length },
    };
  });

  // Sections that are on a semester calendar but have no lecture plan at all are not ready either. Only reported for an
  // unnarrowed view, because a subject or faculty filter would make every other section look planless.
  if (!filter.subject && !filter.faculty && !isFacultyOnly(actor)) {
    const scope = departmentScope(actor, "schedule:read");
    const assignments = await prisma.sectionCalendarAssignment.findMany({
      where: {
        calendar: { ...(scope ? { departmentId: { in: scope } } : {}), ...(filter.dept ? { departmentId: filter.dept } : {}), ...(filter.academicYear ? { academicYear: filter.academicYear } : {}), ...(filter.semester ? { semester: filter.semester } : {}) },
        section: { isActive: true, ...sectionFilter(filter).section, ...(filter.section ? { id: filter.section } : {}) },
      },
      select: { sectionId: true, calendar: { select: { departmentId: true, academicYear: true, semester: true } }, section: { select: { name: true, admissionYear: true, program: { select: { code: true } } } } },
    });
    for (const a of assignments) {
      if (bySection.has(`${a.sectionId}|${a.calendar.academicYear}|${a.calendar.semester}`)) continue;
      sections.push({
        sectionId: a.sectionId,
        sectionName: a.section.name,
        programLabel: programYear(a.section.program.code, a.section.admissionYear),
        departmentId: a.calendar.departmentId,
        academicYear: a.calendar.academicYear,
        semester: a.calendar.semester,
        plans: 0,
        progress: mergeProgress([]),
        completionPercent: null,
        expectedPercent: null,
        health: { status: "NOT_PLANNED", behindPercent: 0, reasons: ["No lecture plan exists for this section and semester"] },
        timetable: "NO_PLAN",
        capacityShortfall: 0,
        attendanceBelow: 0,
        subjectHealth: { onTrack: 0, attention: 0, critical: 0 },
      });
    }
  }
  sections.sort((a, b) => a.programLabel.localeCompare(b.programLabel) || a.sectionName.localeCompare(b.sectionName));

  const byFaculty = new Map<string, SubjectProgress[]>();
  for (const s of subjects) byFaculty.set(s.facultyId, [...(byFaculty.get(s.facultyId) ?? []), s]);
  const faculty: FacultyProgress[] = [...byFaculty.values()]
    .map((list) => {
      const progress = mergeProgress(list.map((s) => s.progress));
      const t = progress.total;
      const config = configs.byDept.get(list[0].departmentId) ?? configs.institution;
      return {
        facultyId: list[0].facultyId,
        facultyName: list[0].facultyName,
        plans: list.length,
        sections: new Set(list.map((s) => s.sectionId)).size,
        progress,
        completionPercent: percent(t.completed, t.required),
        expectedPercent: percent(t.expected, t.required),
        health: classifyHealth({ required: t.required, completed: t.completed, expected: t.expected, cancelled: t.cancelled, unscheduled: t.unscheduled, capacityShortfall: list.reduce((n, s) => n + s.capacityShortfall, 0) }, config),
      };
    })
    .sort((a, b) => a.facultyName.localeCompare(b.facultyName));

  const attention: AttentionItem[] = [];
  for (const sec of sections) {
    const base = { sectionId: sec.sectionId, sectionName: sec.sectionName, programLabel: sec.programLabel };
    if (sec.timetable === "NO_PLAN") attention.push({ ...base, kind: "NO_PLAN", severity: "ATTENTION", subjectCode: null, message: "No lecture plan exists for this section and semester" });
  }
  for (const s of subjects) {
    const base = { sectionId: s.sectionId, sectionName: s.sectionName, programLabel: s.programLabel, subjectCode: s.subjectCode };
    const t = s.progress.total;
    if (s.timetable === "INSUFFICIENT_CAPACITY") attention.push({ ...base, kind: "CAPACITY", severity: "CRITICAL", message: `${s.capacityShortfall} required lecture(s) may not fit in the remaining free slots` });
    else if (t.unscheduled > 0) attention.push({ ...base, kind: "INCOMPLETE_TIMETABLE", severity: "ATTENTION", message: `${t.unscheduled} required lecture(s) are not scheduled` });
    if (s.health.behindPercent > 0 && (s.health.status === "CRITICAL" || s.health.status === "ATTENTION") && s.health.reasons.some((r) => r.includes("behind the schedule"))) {
      attention.push({ ...base, kind: "SCHEDULE_PACE", severity: s.health.status === "CRITICAL" ? "CRITICAL" : "ATTENTION", message: `Schedule pace is ${s.health.behindPercent} points behind the expected completion` });
    }
    if ((s.attendance?.below ?? 0) > 0) attention.push({ ...base, kind: "ATTENDANCE", severity: "ATTENTION", message: `${s.attendance?.below} student(s) below the attendance threshold` });
    if (s.progress.overdueUnmarked > 0) attention.push({ ...base, kind: "UNMARKED", severity: "ATTENTION", message: `${s.progress.overdueUnmarked} past class(es) are not marked yet` });
  }
  attention.sort((a, b) => (a.severity === b.severity ? 0 : a.severity === "CRITICAL" ? -1 : 1));

  const merged = mergeProgress(subjects.map((s) => s.progress));
  const totals = {
    required: merged.total.required,
    scheduled: merged.total.scheduled,
    completed: merged.total.completed,
    pending: merged.total.pending,
    unscheduled: merged.total.unscheduled,
    extraScheduled: merged.total.extraScheduled,
    extraCompleted: merged.total.extraCompleted,
    cancelled: merged.total.cancelled,
    upcomingClasses: merged.records.upcoming,
    cancelledClasses: merged.records.cancelled,
    notConductedClasses: merged.records.notConducted,
    overdueUnmarked: merged.overdueUnmarked,
    onTrack: subjects.filter((s) => s.health.status === "ON_TRACK").length,
    attention: subjects.filter((s) => s.health.status === "ATTENTION").length,
    critical: subjects.filter((s) => s.health.status === "CRITICAL").length,
    plans: subjects.length,
  };
  const timetable = {
    sections: sections.length,
    complete: sections.filter((s) => s.timetable === "COMPLETE").length,
    incomplete: sections.filter((s) => s.timetable === "INCOMPLETE").length,
    insufficientCapacity: sections.filter((s) => s.timetable === "INSUFFICIENT_CAPACITY").length,
    noPlan: sections.filter((s) => s.timetable === "NO_PLAN").length,
  };

  const range = dateRange([...calendars.values()]);
  const weekly: WeekPoint[] = range ? weeklyPoints(await loadWeeklyCounts(prisma, planIds), range) : [];
  return { totals, timetable, subjects, sections, faculty, attention, weekly, attendanceTruncated: truncated };
}

// Changes / history -------------------------------------------------------------------------------

/** Lecture-change rows the actor may see (students none; faculty-only users their own classes; others their departments). */
export function lectureChangeWhere(actor: Actor, filter: { planIds?: string[]; lectureId?: string; sectionId?: string; subjectId?: string }): Prisma.LectureChangeWhereInput {
  const and: Prisma.LectureChangeWhereInput[] = [];
  const scope = departmentScope(actor, "schedule:read");
  if (scope) and.push({ session: { subject: { departmentId: { in: scope } } } });
  if (isFacultyOnly(actor)) and.push({ session: { facultyId: actor.userId } });
  if (filter.planIds) and.push({ session: { planId: { in: filter.planIds } } });
  if (filter.lectureId) and.push({ sessionId: filter.lectureId });
  if (filter.sectionId) and.push({ session: { sectionId: filter.sectionId } });
  if (filter.subjectId) and.push({ session: { subjectId: filter.subjectId } });
  return { AND: and };
}

/** Lecture changes as readable rows, newest first. The caller supplies an already scoped `where`. */
export async function loadChangeViews(where: Prisma.LectureChangeWhereInput, page: { take: number; skip?: number }): Promise<ChangeView[]> {
  const rows = await prisma.lectureChange.findMany({
    where,
    include: { session: { select: { type: true, subject: { select: { code: true, name: true } }, section: { select: { name: true } } } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: page.take,
    skip: page.skip ?? 0,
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

/** One class's change history (the class drawer) or a plan's. Not paginated: a single class has a short history. */
export async function listChanges(actor: Actor, filter: { planIds?: string[]; lectureId?: string }, take = 100): Promise<ChangeView[]> {
  await authorizeSchedule(actor, "VIEW", "schedule:read");
  // Change history names staff and reasons; students never see it.
  if (isStudentOnly(actor)) return [];
  return loadChangeViews(lectureChangeWhere(actor, filter), { take });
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
    prisma.subject.findMany({ where: { isActive: true, ...(scope ? { departmentId: { in: scope } } : {}) }, select: { id: true, code: true, name: true, departmentId: true, semester: true }, orderBy: { code: "asc" } }),
    isFacultyOnly(actor)
      ? Promise.resolve([{ id: actor.userId, name: actor.name ?? actor.email ?? "Me" }])
      : holdsWide(actor, "schedule:read")
      ? prisma.user.findMany({ where: { roles: { some: { role: "FACULTY" } }, profile: { status: "ACTIVE", ...(scope ? { departmentId: { in: scope } } : {}) } }, select: { id: true, name: true }, orderBy: { name: "asc" } })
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
