import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { programYear } from "@/modules/institution/shared";
import { prisma } from "@/lib/db/prisma";
import { sectionShortfall } from "./calc";
import { LIVE_STATUSES, loadCalendarRow, toCalendarInput, userNames, type CalendarRow, type Db } from "./data";
import { BusyIndex, enumerateInstances, freeCapacity, sectionRange, type CalendarInput, type Instance } from "./engine";
import { planGeneration } from "./generation-plan";
import { authorizeDepartmentWrite } from "./scope";
import { reconcilePlan } from "./teaching";
import type { Readiness, ReadinessIssue, ReadinessPlanRow, ReadinessSectionRow, ReadinessUnscheduled } from "./shared";

export interface ReadinessScope {
  sectionIds?: string[] | null;
  planIds?: string[];
}

export interface ReadinessOptions extends ReadinessScope {
  /** Rank feasible slots by the default scheduling preferences, exactly as generation will when asked to. */
  softPreferences?: boolean;
  fromDate?: string;
}

interface PlanFacts {
  id: string;
  sectionId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  facultyId: string;
  theoryRoomId: string | null;
  practicalRoomId: string | null;
  sessions: { id: string; type: "THEORY" | "PRACTICAL"; durationMinutes: number | null; live: boolean }[];
}

export interface SetupAssessment {
  blockers: ReadinessIssue[];
  warnings: ReadinessIssue[];
  /** Plans that cannot be generated until their blockers are fixed. */
  blockedPlanIds: Set<string>;
  plans: PlanFacts[];
  assignments: { facultyId: string; subjectId: string; sectionId: string; subjectCode: string }[];
  sections: Map<string, { label: string; active: boolean; weeklyMode: "INHERIT" | "CUSTOM" }>;
  calendarInput: CalendarInput;
}

const sectionLabel = (s: { name: string; admissionYear: number; program: { code: string } }) => `Section ${s.name} · ${programYear(s.program.code, s.admissionYear)}`;
const remaining = (p: PlanFacts) => ({ theory: p.sessions.filter((s) => !s.live && s.type === "THEORY").length, practical: p.sessions.filter((s) => !s.live && s.type === "PRACTICAL").length });

/**
 * Everything that must be true before a timetable is generated, apart from the forecast itself. A blocker is a setup
 * problem that would make the result wrong or misleading and stops generation; a warning is information that does not.
 */
export async function assessSetup(db: Db, calendar: CalendarRow, scope: ReadinessScope = {}): Promise<SetupAssessment> {
  const blockers: ReadinessIssue[] = [];
  const warnings: ReadinessIssue[] = [];
  const blockedPlanIds = new Set<string>();
  const block = (code: string, message: string, extra: { sectionId?: string; planId?: string } = {}) => blockers.push({ severity: "BLOCKER", code, message, ...extra });
  const warn = (code: string, message: string, extra: { sectionId?: string; planId?: string } = {}) => warnings.push({ severity: "WARNING", code, message, ...extra });
  const calendarInput = toCalendarInput(calendar);
  const sectionFilter = scope.sectionIds?.length ? { in: scope.sectionIds } : undefined;

  if (calendar.status === "DRAFT") block("CALENDAR_DRAFT", "The calendar is still a draft. Set it to Active before generating a timetable.");
  if (calendarInput.slots.length === 0) block("CALENDAR_NO_SLOTS", "The calendar has no lecture slots. Add slots and a weekly pattern first.");

  const [planRows, assignmentRows] = await Promise.all([
    db.subjectLecturePlan.findMany({
      where: {
        academicYear: calendar.academicYear,
        semester: calendar.semester,
        subject: { departmentId: calendar.departmentId },
        ...(sectionFilter ? { sectionId: sectionFilter } : {}),
        ...(scope.planIds?.length ? { id: { in: scope.planIds } } : {}),
      },
      include: {
        subject: { select: { code: true, name: true } },
        sessions: { orderBy: { sequence: "asc" }, select: { id: true, type: true, durationMinutes: true, lectures: { where: { status: { in: [...LIVE_STATUSES] }, kind: "BASELINE" }, select: { id: true }, take: 1 } } },
      },
      orderBy: [{ subject: { code: "asc" } }, { sectionId: "asc" }],
    }),
    db.facultySubjectAssignment.findMany({
      where: {
        academicYear: calendar.academicYear,
        subject: { departmentId: calendar.departmentId, semester: calendar.semester, isActive: true },
        section: { isActive: true, program: { departmentId: calendar.departmentId } },
        ...(sectionFilter ? { sectionId: sectionFilter } : {}),
      },
      select: { facultyId: true, subjectId: true, sectionId: true, subject: { select: { code: true } } },
    }),
  ]);
  const plans: PlanFacts[] = planRows.map((p) => ({
    id: p.id,
    sectionId: p.sectionId,
    subjectId: p.subjectId,
    subjectCode: p.subject.code,
    subjectName: p.subject.name,
    facultyId: p.facultyId,
    theoryRoomId: p.theoryRoomId,
    practicalRoomId: p.practicalRoomId,
    sessions: p.sessions.map((s) => ({ id: s.id, type: s.type, durationMinutes: s.durationMinutes, live: s.lectures.length > 0 })),
  }));
  const assignments = assignmentRows.map((a) => ({ facultyId: a.facultyId, subjectId: a.subjectId, sectionId: a.sectionId, subjectCode: a.subject.code }));

  const sectionIds = [...new Set([...plans.map((p) => p.sectionId), ...assignments.map((a) => a.sectionId), ...(scope.sectionIds ?? [])])];
  const sectionRows = sectionIds.length ? await db.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, name: true, admissionYear: true, isActive: true, program: { select: { code: true } } } }) : [];
  const sections = new Map(sectionRows.map((s) => [s.id, { label: sectionLabel(s), active: s.isActive, weeklyMode: calendar.sections.find((a) => a.sectionId === s.id)?.weeklyMode ?? ("INHERIT" as const) }]));
  const labelOf = (id: string) => sections.get(id)?.label ?? "Section";

  // Subjects assigned to a section that have no lecture plan yet are worth a warning but do not stop the others.
  const planned = new Set(plans.map((p) => `${p.subjectId}|${p.sectionId}`));
  const names = await userNames(db, [...assignments.map((a) => a.facultyId), ...plans.map((p) => p.facultyId)]);
  for (const a of assignments.filter((x) => !planned.has(`${x.subjectId}|${x.sectionId}`))) {
    warn("PLAN_MISSING", `${a.subjectCode} is assigned to ${names.get(a.facultyId) ?? "a faculty member"} for ${labelOf(a.sectionId)} but has no lecture plan, so it will not be scheduled.`, { sectionId: a.sectionId });
  }

  // Rooms named by plans must exist and be active.
  const roomIds = [...new Set(plans.flatMap((p) => [p.theoryRoomId, p.practicalRoomId]).filter((id): id is string => !!id))];
  const rooms = roomIds.length ? new Map((await db.academicRoom.findMany({ where: { id: { in: roomIds } }, select: { id: true, code: true, isActive: true, departmentId: true } })).map((r) => [r.id, r])) : new Map();
  const assigned = new Set(assignments.map((a) => `${a.facultyId}|${a.subjectId}|${a.sectionId}`));

  // Slot lengths a section can actually use, for the duration warnings.
  const longest = new Map<string, number>();
  const lengthsOf = (sectionId: string): Instance[] => enumerateInstances(calendarInput, sectionId).instances;
  const usedSlots = new Set<string>();

  const bySection = new Map<string, PlanFacts[]>();
  for (const p of plans) bySection.set(p.sectionId, [...(bySection.get(p.sectionId) ?? []), p]);
  for (const [sectionId, list] of bySection) {
    const open = list.filter((p) => p.sessions.some((s) => !s.live));
    if (!open.length) continue;
    const section = sections.get(sectionId);
    const range = sectionRange(calendarInput, sectionId);
    const inWindow = lengthsOf(sectionId).filter((i) => i.date >= range.startDate && i.date <= range.endDate);
    for (const i of inWindow) usedSlots.add(i.slotId);
    longest.set(sectionId, Math.max(0, ...inWindow.map((i) => i.endMinutes - i.startMinutes)));
    if (section && !section.active) {
      block("SECTION_INACTIVE", `${section.label} is inactive.`, { sectionId });
      for (const p of open) blockedPlanIds.add(p.id);
    } else if (inWindow.length === 0) {
      block("SECTION_NO_SLOTS", `${labelOf(sectionId)} has no lecture slots within its semester dates${section?.weeklyMode === "CUSTOM" ? " (its own weekly calendar has no usable slots)" : ""}.`, { sectionId });
      for (const p of open) blockedPlanIds.add(p.id);
    }
  }

  for (const plan of plans) {
    const rest = remaining(plan);
    const left = rest.theory + rest.practical;
    const where = `${plan.subjectCode} · ${labelOf(plan.sectionId)}`;
    if (plan.sessions.length === 0) {
      warn("PLAN_EMPTY", `${where} has no planned sessions.`, { planId: plan.id, sectionId: plan.sectionId });
      continue;
    }
    if (left === 0) continue;
    // assertTeaches, in bulk: the plan's faculty must still be assigned to this subject and section for the year.
    if (!assigned.has(`${plan.facultyId}|${plan.subjectId}|${plan.sectionId}`)) {
      block("FACULTY_NOT_ASSIGNED", `${names.get(plan.facultyId) ?? "The plan's faculty member"} is no longer assigned to ${where}. Assign them under Subject Management > Faculty Assignments or change the plan's faculty.`, { planId: plan.id, sectionId: plan.sectionId });
      blockedPlanIds.add(plan.id);
    }
    for (const [kind, id] of [["theory room", plan.theoryRoomId], ["practical lab", plan.practicalRoomId]] as const) {
      if (!id) continue;
      const room = rooms.get(id);
      if (!room || !room.isActive) {
        block("ROOM_UNAVAILABLE", `The ${kind} of ${where} ${room ? `(${room.code}) is inactive` : "no longer exists"}.`, { planId: plan.id, sectionId: plan.sectionId });
        blockedPlanIds.add(plan.id);
      } else if (room.departmentId && room.departmentId !== calendar.departmentId) {
        warn("ROOM_OTHER_DEPARTMENT", `The ${kind} of ${where} (${room.code}) belongs to another department.`, { planId: plan.id, sectionId: plan.sectionId });
      }
    }
    const reconciliation = await reconcilePlan(db, plan.id);
    if (reconciliation.structured && !reconciliation.ok) {
      block("PLAN_RECONCILIATION", `${where}: the teaching plan and the lecture requirements disagree. ${reconciliation.messages.join("; ")}`, { planId: plan.id, sectionId: plan.sectionId });
      blockedPlanIds.add(plan.id);
    }
    // Planned minutes are an estimate of teaching time, so they only produce a warning until the data has been checked.
    const limit = longest.get(plan.sectionId) ?? 0;
    const tooLong = plan.sessions.filter((s) => !s.live && s.durationMinutes !== null && limit > 0 && s.durationMinutes > limit).length;
    if (tooLong > 0) warn("DURATION_EXCEEDS_SLOT", `${tooLong} planned lecture(s) of ${where} are estimated longer than the longest slot available (${limit} minutes). Durations are not used for scheduling yet.`, { planId: plan.id, sectionId: plan.sectionId });
  }

  for (const slot of calendar.slots.filter((s) => s.kind === "LECTURE" && usedSlots.has(s.id))) {
    const length = slot.endMinutes - slot.startMinutes;
    if (length !== calendar.lectureMinutes) warn("SLOT_LENGTH", `Slot ${slot.number} is ${length} minutes long, but the lecture duration is ${calendar.lectureMinutes} minutes.`);
  }

  return { blockers, warnings, blockedPlanIds, plans, assignments, sections, calendarInput };
}

const sum = (a: { theory: number; practical: number }) => a.theory + a.practical;

/** Setup checks plus a dry run of the real generation engine for the same scope and options. Reads only. */
export async function computeReadiness(db: Db, calendar: CalendarRow, options: ReadinessOptions = {}): Promise<Readiness> {
  const setup = await assessSetup(db, calendar, options);
  const blockers = [...setup.blockers];
  const warnings = [...setup.warnings];
  const run = await planGeneration(db, calendar, { planIds: options.planIds, sectionIds: options.sectionIds, fromDate: options.fromDate, softPreferences: options.softPreferences, exclude: setup.blockedPlanIds });
  const { result, calendarInput, busy, fromDate } = run;
  const names = await userNames(db, setup.plans.map((p) => p.facultyId));

  const placedBy = new Map<string, number>();
  for (const p of result.placements) placedBy.set(p.planId, (placedBy.get(p.planId) ?? 0) + 1);
  const missedBy = new Map<string, number>();
  for (const u of result.unscheduled) missedBy.set(u.planId, (missedBy.get(u.planId) ?? 0) + 1);

  const planRows: ReadinessPlanRow[] = setup.plans.map((p) => {
    const required = { theory: p.sessions.filter((s) => s.type === "THEORY").length, practical: p.sessions.filter((s) => s.type === "PRACTICAL").length };
    return {
      planId: p.id,
      sectionId: p.sectionId,
      subjectCode: p.subjectCode,
      subjectName: p.subjectName,
      facultyId: p.facultyId,
      facultyName: names.get(p.facultyId) ?? "Unknown faculty",
      required,
      scheduled: p.sessions.filter((s) => s.live).length,
      remaining: remaining(p),
      expectedPlaced: placedBy.get(p.id) ?? 0,
      expectedUnscheduled: missedBy.get(p.id) ?? 0,
    };
  });
  const subjectOf = new Map(planRows.map((p) => [p.planId, p.subjectCode]));
  const sectionOf = new Map(planRows.map((p) => [p.planId, p.sectionId]));

  // Per section: capacity before and after existing bookings, an estimate of the shortfall, and the dry-run outcome.
  const busyIndex = new BusyIndex(busy);
  const sectionRows: ReadinessSectionRow[] = [];
  for (const [sectionId, info] of [...setup.sections].sort((a, b) => a[1].label.localeCompare(b[1].label))) {
    const plansHere = planRows.filter((p) => p.sectionId === sectionId);
    const range = sectionRange(calendarInput, sectionId);
    const instances = enumerateInstances(calendarInput, sectionId).instances.filter((i) => i.date >= range.startDate && i.date <= range.endDate && i.date >= fromDate);
    const tally = (c: { theoryOnly: number; practicalOnly: number; any: number }) => ({ theory: c.theoryOnly, practical: c.practicalOnly, any: c.any, total: c.theoryOnly + c.practicalOnly + c.any });
    const count = (cap: ReturnType<typeof freeCapacity>) => tally(cap);
    const all = count({ theoryOnly: instances.filter((i) => i.pattern === "THEORY").length, practicalOnly: instances.filter((i) => i.pattern === "PRACTICAL").length, any: instances.filter((i) => i.pattern === "ANY").length });
    const free = freeCapacity(instances, busyIndex, { sectionId });
    const needs = plansHere
      .filter((p) => !setup.blockedPlanIds.has(p.planId))
      .map((p) => ({ planId: p.planId, facultyId: p.facultyId, theory: p.remaining.theory, practical: p.remaining.practical }))
      .filter((n) => n.theory + n.practical > 0);
    const estimate = needs.length ? sectionShortfall(needs, free, (facultyId) => freeCapacity(instances, busyIndex, { sectionId, facultyId })).total : 0;
    sectionRows.push({
      sectionId,
      label: info.label,
      weeklyMode: info.weeklyMode,
      assignedSubjects: setup.assignments.filter((a) => a.sectionId === sectionId).length,
      plans: plansHere.length,
      remaining: plansHere.reduce((n, p) => n + sum(p.remaining), 0),
      instances: all,
      free: count(free),
      estimatedShortfall: estimate,
      expectedPlaced: plansHere.reduce((n, p) => n + p.expectedPlaced, 0),
      expectedUnscheduled: plansHere.reduce((n, p) => n + p.expectedUnscheduled, 0),
    });
  }

  const unscheduled: ReadinessUnscheduled[] = result.unscheduled.map((u) => ({
    planId: u.planId,
    sectionId: sectionOf.get(u.planId) ?? "",
    subjectCode: subjectOf.get(u.planId) ?? "",
    sequence: u.sequence,
    type: u.type,
    reason: u.reason,
    cause: u.cause ?? null,
    message: u.message,
    detail: u.detail ?? null,
  }));

  const remainingTotal = planRows.reduce((n, p) => n + sum(p.remaining), 0);
  const plannable = planRows.filter((p) => !setup.blockedPlanIds.has(p.planId)).reduce((n, p) => n + sum(p.remaining), 0);
  // A shortfall is only a warning while the engine can still place something; with nothing placeable the draft would be empty.
  if (blockers.length === 0 && plannable > 0 && result.placements.length === 0) {
    const first = result.unscheduled.find((u) => u.cause !== "SEQUENCE_BLOCKED");
    blockers.push({ severity: "BLOCKER", code: "NOTHING_SCHEDULABLE", message: `None of the ${plannable} remaining lecture(s) can be placed. ${first?.detail ?? "There is no free compatible slot."}` });
  }
  for (const row of sectionRows.filter((s) => s.expectedUnscheduled > 0 && (s.expectedPlaced > 0 || blockers.length > 0))) {
    const reasons = new Map<string, number>();
    for (const u of unscheduled.filter((x) => x.sectionId === row.sectionId)) reasons.set(u.cause ?? u.reason, (reasons.get(u.cause ?? u.reason) ?? 0) + 1);
    const why = [...reasons].map(([cause, n]) => `${n} ${cause.toLowerCase().replace(/_/g, " ")}`).join(", ");
    warnings.push({ severity: "WARNING", code: "CAPACITY_SHORTFALL", message: `${row.label}: ${row.expectedUnscheduled} of ${row.expectedPlaced + row.expectedUnscheduled} remaining lecture(s) cannot be placed (${why}). They will be listed as unscheduled, not dropped.`, sectionId: row.sectionId });
  }
  if (result.report.soft?.relaxed) warnings.push({ severity: "WARNING", code: "PREFERENCES_RELAXED", message: "Scheduling preferences would leave lectures unplaced, so they were relaxed for this forecast." });

  return {
    calendarId: calendar.id,
    calendarLabel: `${calendar.academicYear} · Semester ${calendar.semester}`,
    status: calendar.status,
    ready: blockers.length === 0,
    scope: { sectionIds: options.sectionIds?.length ? [...options.sectionIds] : null },
    options: { softPreferences: !!options.softPreferences },
    totals: {
      assignedSubjects: setup.assignments.length,
      plans: setup.plans.length,
      required: planRows.reduce((n, p) => n + sum(p.required), 0),
      scheduled: planRows.reduce((n, p) => n + p.scheduled, 0),
      remaining: remainingTotal,
      availableInstances: sectionRows.reduce((n, s) => n + s.instances.total, 0),
      expectedPlaced: result.placements.length,
      expectedUnscheduled: result.unscheduled.length,
    },
    blockers,
    warnings,
    sections: sectionRows,
    plans: planRows,
    unscheduled,
    soft: result.report.soft ? { violations: result.report.soft.violations.length, relaxed: result.report.soft.relaxed } : null,
  };
}

export async function getReadiness(actor: Actor, input: ReadinessOptions & { calendarId: string }): Promise<Readiness> {
  const calendar = await loadCalendarRow(prisma, input.calendarId);
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  const sectionIds = input.sectionIds?.length ? [...new Set(input.sectionIds)] : undefined;
  if (sectionIds) await assertSectionsOfDepartment(calendar.departmentId, sectionIds);
  return computeReadiness(prisma, calendar, { ...input, sectionIds });
}

/** Sections named by a request must exist and belong to the calendar's department. */
export async function assertSectionsOfDepartment(departmentId: string, sectionIds: string[], db: Db = prisma): Promise<void> {
  const rows = await db.section.findMany({ where: { id: { in: sectionIds } }, select: { id: true, program: { select: { departmentId: true } } } });
  if (rows.length !== sectionIds.length) throw AppError.validation("One of the selected sections does not exist");
  if (rows.some((r) => r.program.departmentId !== departmentId)) throw AppError.validation("Sections must belong to the calendar's department");
}
