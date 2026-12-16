import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { programYear } from "@/modules/institution/shared";
import { capacityShortfall } from "./calc";
import { computeCalendarImpact } from "./calendar-impact";
import { assertCalendarEditable, loadCalendarRow, lockSchedule, toCalendarInput, type CalendarRow, type Db } from "./data";
import { enumerateInstances, sectionRange, type CalendarInput, type WeeklyCell } from "./engine";
import type { WeeklyCellInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite, authorizeSchedule } from "./scope";
import { impactError } from "./sections";
import { WEEKDAY_LABELS, type SectionWeeklyView, type WeeklyModeValue } from "./shared";

interface SectionRow {
  id: string;
  name: string;
  admissionYear: number;
  isActive: boolean;
  program: { code: string; departmentId: string };
}

const sectionLabel = (s: SectionRow) => `Section ${s.name} · ${programYear(s.program.code, s.admissionYear)}`;
const sectionSelect = { id: true, name: true, admissionYear: true, isActive: true, program: { select: { code: true, departmentId: true } } } satisfies Prisma.SectionSelect;

async function loadSection(db: Db, sectionId: string, calendar: Pick<CalendarRow, "departmentId">): Promise<SectionRow> {
  const section = await db.section.findUnique({ where: { id: sectionId }, select: sectionSelect });
  if (!section) throw AppError.notFound("Section not found");
  if (section.program.departmentId !== calendar.departmentId) throw AppError.validation("The section does not belong to this calendar's department");
  return section;
}

export interface ResolvedCell { weekday: number; slotId: string; slotNumber: number; pattern: WeeklyCell["pattern"] }

export interface SectionWeeklyCheck {
  errors: string[];
  warnings: string[];
  cells: ResolvedCell[];
  capacity: SectionWeeklyView["capacity"];
  required: SectionWeeklyView["required"];
}

/** The calendar as the engine sees it with one section's weekly pattern replaced (or removed, so the section inherits). */
function withSectionWeekly(calendar: CalendarRow, sectionId: string, mode: WeeklyModeValue, cells: ResolvedCell[]): CalendarInput {
  const input = toCalendarInput(calendar);
  const sectionWeekly = { ...(input.sectionWeekly ?? {}) };
  if (mode === "CUSTOM") sectionWeekly[sectionId] = cells.map((c) => ({ weekday: c.weekday, slotId: c.slotId, pattern: c.pattern }));
  else delete sectionWeekly[sectionId];
  return { ...input, sectionWeekly };
}

async function requiredLectures(db: Db, calendar: CalendarRow, sectionId: string): Promise<SectionWeeklyView["required"]> {
  const rows = await db.plannedLectureSession.findMany({
    where: { plan: { sectionId, academicYear: calendar.academicYear, semester: calendar.semester, subject: { departmentId: calendar.departmentId } } },
    select: { type: true },
  });
  return { theory: rows.filter((r) => r.type === "THEORY").length, practical: rows.filter((r) => r.type === "PRACTICAL").length };
}

function capacityOf(input: CalendarInput, sectionId: string): SectionWeeklyView["capacity"] {
  const range = sectionRange(input, sectionId);
  const free = { theory: 0, practical: 0, any: 0 };
  for (const inst of enumerateInstances(input, sectionId).instances) {
    if (inst.date < range.startDate || inst.date > range.endDate) continue;
    if (inst.pattern === "THEORY") free.theory++;
    else if (inst.pattern === "PRACTICAL") free.practical++;
    else free.any++;
  }
  return { ...free, total: free.theory + free.practical + free.any };
}

/**
 * The single validation path for a section's weekly pattern: manual edits and Excel imports both end here, and the
 * engine's conflict check judges the result. Errors block the save; warnings do not. Pure apart from reading plans.
 */
export async function validateSectionWeekly(db: Db, calendar: CalendarRow, section: SectionRow, mode: WeeklyModeValue, input: WeeklyCellInput[]): Promise<SectionWeeklyCheck> {
  const errors: string[] = [];
  const warnings: string[] = [];
  if (section.program.departmentId !== calendar.departmentId) errors.push("The section does not belong to this calendar's department.");
  if (!section.isActive) errors.push(`${sectionLabel(section)} is inactive.`);

  const cells: ResolvedCell[] = [];
  if (mode === "CUSTOM") {
    const seen = new Set<string>();
    for (const cell of input) {
      const label = `${WEEKDAY_LABELS[cell.weekday]}, slot ${cell.slotNumber}`;
      const slot = calendar.slots.find((s) => s.number === cell.slotNumber);
      if (!slot) errors.push(`${label}: slot ${cell.slotNumber} does not exist in this calendar.`);
      else if (slot.kind !== "LECTURE") errors.push(`${label}: slot ${cell.slotNumber} is a ${slot.kind.toLowerCase()}, not a lecture slot.`);
      if (!calendar.workingDays.includes(cell.weekday)) errors.push(`${label}: ${WEEKDAY_LABELS[cell.weekday]} is not a working day of this calendar.`);
      const key = `${cell.weekday}|${cell.slotNumber}`;
      if (seen.has(key)) errors.push(`${label}: listed more than once.`);
      seen.add(key);
      if (slot && slot.kind === "LECTURE") cells.push({ weekday: cell.weekday, slotId: slot.id, slotNumber: slot.number, pattern: cell.pattern });
    }
    if (input.length === 0) errors.push("A custom weekly calendar needs at least one slot. Choose Inherit to follow the department calendar.");
  }

  const proposed = withSectionWeekly(calendar, section.id, mode, errors.length ? [] : cells);
  const capacity = capacityOf(proposed, section.id);
  const required = await requiredLectures(db, calendar, section.id);
  if (mode === "CUSTOM" && !errors.length && capacity.total === 0) errors.push("This weekly calendar gives the section no lecture opportunities within its semester dates.");
  const shortfall = capacityShortfall(required.theory, required.practical, { theoryOnly: capacity.theory, practicalOnly: capacity.practical, any: capacity.any });
  if (!errors.length && shortfall > 0) {
    warnings.push(`${capacity.total} lecture opportunities for ${required.theory + required.practical} planned lectures: about ${shortfall} would not fit even before other bookings are considered.`);
  }
  return { errors, warnings, cells, capacity, required };
}

function toView(calendar: CalendarRow, section: SectionRow, mode: WeeklyModeValue, own: ResolvedCell[], check: Pick<SectionWeeklyCheck, "capacity" | "required" | "warnings">): SectionWeeklyView {
  const numberOf = new Map(calendar.slots.map((s) => [s.id, s.number]));
  return {
    calendarId: calendar.id,
    sectionId: section.id,
    sectionLabel: sectionLabel(section),
    mode,
    cells: own,
    defaultCells: calendar.weekly.map((w) => ({ weekday: w.weekday, slotId: w.slotId, slotNumber: numberOf.get(w.slotId) ?? 0, pattern: w.pattern })),
    capacity: check.capacity,
    required: check.required,
    warnings: check.warnings,
  };
}

export async function getSectionWeekly(actor: Actor, calendarId: string, sectionId: string): Promise<SectionWeeklyView> {
  const calendar = await loadCalendarRow(prisma, calendarId);
  await authorizeSchedule(actor, "VIEW", "schedule:read", { departmentId: calendar.departmentId });
  const section = await loadSection(prisma, sectionId, calendar);
  const assignment = calendar.sections.find((a) => a.sectionId === sectionId);
  const mode: WeeklyModeValue = assignment?.weeklyMode ?? "INHERIT";
  const numberOf = new Map(calendar.slots.map((s) => [s.id, s.number]));
  const own = mode === "CUSTOM" ? calendar.sectionWeekly.filter((w) => w.sectionId === sectionId).map((w) => ({ weekday: w.weekday, slotId: w.slotId, slotNumber: numberOf.get(w.slotId) ?? 0, pattern: w.pattern })) : [];
  const proposed = toCalendarInput(calendar);
  return toView(calendar, section, mode, own, { capacity: capacityOf(proposed, sectionId), required: await requiredLectures(prisma, calendar, sectionId), warnings: [] });
}

/**
 * Applies a section's weekly pattern inside the caller's transaction (the schedule lock must be held). Used by manual
 * saves and by import commits, so both are validated, impact-checked and audited identically.
 */
export async function applySectionWeekly(
  tx: Prisma.TransactionClient,
  actor: Actor,
  calendarId: string,
  sectionId: string,
  input: { mode: WeeklyModeValue; cells: WeeklyCellInput[]; acknowledgeImpact: boolean },
  source: "MANUAL" | "IMPORT" = "MANUAL",
): Promise<SectionWeeklyCheck> {
  const calendar = await loadCalendarRow(tx, calendarId);
  assertCalendarEditable(actor, calendar.status);
  const section = await loadSection(tx, sectionId, calendar);
  const check = await validateSectionWeekly(tx, calendar, section, input.mode, input.cells);
  if (check.errors.length) throw AppError.validation(check.errors[0], { issues: check.errors });

  const impact = await computeCalendarImpact(tx, calendarId, withSectionWeekly(calendar, sectionId, input.mode, check.cells), { sectionId });
  if (impact.scheduled > 0 && !input.acknowledgeImpact) throw impactError(impact);

  const before = calendar.sections.find((a) => a.sectionId === sectionId);
  await tx.sectionCalendarAssignment.upsert({
    where: { calendarId_sectionId: { calendarId, sectionId } },
    create: { calendarId, sectionId, weeklyMode: input.mode },
    update: { weeklyMode: input.mode },
  });
  await tx.sectionWeeklySlot.deleteMany({ where: { calendarId, sectionId } });
  if (input.mode === "CUSTOM") {
    await tx.sectionWeeklySlot.createMany({ data: check.cells.map((c) => ({ calendarId, sectionId, weekday: c.weekday, slotId: c.slotId, pattern: c.pattern })) });
  }
  const previousCells = calendar.sectionWeekly.filter((w) => w.sectionId === sectionId).length;
  await recordAudit(tx, {
    actor: auditActor(actor),
    action: "SCHEDULE_SECTION_WEEKLY_SAVED",
    targetType: "SCHEDULE",
    targetId: calendarId,
    targetLabel: sectionLabel(section),
    summary: input.mode === "CUSTOM" ? `Set a custom weekly calendar of ${check.cells.length} slot(s) for ${sectionLabel(section)}${source === "IMPORT" ? " from an Excel import" : ""}` : `${sectionLabel(section)} now follows the department weekly calendar`,
    changes: {
      departmentId: calendar.departmentId,
      sectionId,
      from: { mode: before?.weeklyMode ?? "INHERIT", slots: previousCells },
      to: { mode: input.mode, slots: check.cells.length },
      acknowledgedImpact: impact.scheduled > 0 ? impact.scheduled : undefined,
    },
  });
  return check;
}

export async function saveSectionWeekly(actor: Actor, calendarId: string, sectionId: string, input: { mode: WeeklyModeValue; cells: WeeklyCellInput[]; acknowledgeImpact: boolean }): Promise<SectionWeeklyView> {
  const head = await prisma.semesterCalendar.findUnique({ where: { id: calendarId }, select: { departmentId: true } });
  if (!head) throw AppError.notFound("Semester calendar not found");
  await authorizeDepartmentWrite(actor, "EDIT", head.departmentId);
  await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    await applySectionWeekly(tx, actor, calendarId, sectionId, input);
  });
  return getSectionWeekly(actor, calendarId, sectionId);
}
