import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { AppError } from "@/lib/errors/app-error";
import type { Actor } from "@/lib/permissions/types";
import { recordAudit } from "@/modules/audit/record";
import { programYear } from "@/modules/institution/shared";
import { diffDays } from "./engine";
import { assertCalendarEditable, effectiveDates, lockSchedule, type Db } from "./data";
import type { SectionDatesInput } from "./schemas";
import { auditActor, authorizeDepartmentWrite } from "./scope";
import { isoDate, toDbDate, type DateImpact, type SectionDatesResult, type SectionDatesRow, type SectionDatesView } from "./shared";

/** A semester is never longer than this; it also bounds the dates the scheduling engine enumerates. */
const MAX_SEMESTER_DAYS = 366;

type Tx = Prisma.TransactionClient;
type CalendarDefaults = { id: string; departmentId: string; academicYear: string; semester: number; startDate: Date; endDate: Date };

const sectionLabel = (s: { name: string; admissionYear: number; program: { code: string } }) => `Section ${s.name} · ${programYear(s.program.code, s.admissionYear)}`;
const sectionSelect = { id: true, name: true, admissionYear: true, isActive: true, program: { select: { code: true, departmentId: true } } } satisfies Prisma.SectionSelect;

/** Rejects an effective range that is reversed or longer than a semester can be. */
export function validateRange(start: string, end: string, label: string, paths: { start: string; end: string } = { start: "startDate", end: "endDate" }): void {
  if (end < start) {
    throw AppError.validation(`${label}: the start date must not be after the end date`, [{ path: [paths.start], message: "Start date must not be after the end date" }]);
  }
  if (diffDays(start, end) + 1 > MAX_SEMESTER_DAYS) {
    throw AppError.validation(`${label}: a semester cannot be longer than ${MAX_SEMESTER_DAYS} days`, [{ path: [paths.end], message: `A semester cannot be longer than ${MAX_SEMESTER_DAYS} days` }]);
  }
}

async function loadDepartmentSections(db: Db, departmentId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  const sections = await db.section.findMany({ where: { id: { in: unique } }, select: sectionSelect });
  if (sections.length !== unique.length) throw AppError.validation("One of the selected sections does not exist");
  if (sections.some((s) => s.program.departmentId !== departmentId)) throw AppError.validation("Sections must belong to the calendar's department");
  return sections;
}

/**
 * Scheduled lectures of the calendar that fall outside the given effective ranges (by section id), plus
 * completed ones for information. Lectures are only ever counted here, never changed.
 */
export async function computeImpact(db: Db, calendarId: string, ranges: Map<string, { startDate: string; endDate: string }>): Promise<DateImpact> {
  const impact: DateImpact = { scheduled: 0, completed: 0, sections: [] };
  if (!ranges.size) return impact;
  const rows = await db.lectureSession.findMany({
    where: {
      calendarId,
      status: { in: ["SCHEDULED", "COMPLETED"] },
      OR: [...ranges].map(([sectionId, r]) => ({ sectionId, OR: [{ date: { lt: toDbDate(r.startDate) } }, { date: { gt: toDbDate(r.endDate) } }] })),
    },
    select: { sectionId: true, status: true, date: true, section: { select: { name: true } } },
  });
  const bySection = new Map<string, DateImpact["sections"][number]>();
  for (const row of rows) {
    const date = isoDate(row.date);
    const entry = bySection.get(row.sectionId) ?? { sectionId: row.sectionId, sectionName: row.section.name, scheduled: 0, completed: 0, earliest: date, latest: date };
    if (row.status === "SCHEDULED") entry.scheduled++;
    else entry.completed++;
    if (date < entry.earliest) entry.earliest = date;
    if (date > entry.latest) entry.latest = date;
    bySection.set(row.sectionId, entry);
  }
  impact.sections = [...bySection.values()].sort((a, b) => a.sectionName.localeCompare(b.sectionName));
  impact.scheduled = impact.sections.reduce((n, s) => n + s.scheduled, 0);
  impact.completed = impact.sections.reduce((n, s) => n + s.completed, 0);
  return impact;
}

export function impactError(impact: DateImpact): AppError {
  const sections = impact.sections.filter((s) => s.scheduled > 0).length;
  const what = impact.byKind ? "would no longer fit the calendar (outside its dates, on a day off, or in a slot or weekly pattern that no longer applies)" : "fall outside the new semester dates";
  return new AppError(
    "CONFLICT",
    `${impact.scheduled} scheduled lecture(s) in ${sections} section(s) ${what}. Review the impact and confirm to continue; no lecture is changed automatically.`,
    { impact },
  );
}

/** Puts sections on the calendar so they inherit its default dates; sections already on it keep their overrides. */
export async function addSectionsToCalendar(tx: Tx, actor: Actor, calendar: CalendarDefaults, sectionIds: string[]): Promise<void> {
  if (!sectionIds.length) return;
  const sections = await loadDepartmentSections(tx, calendar.departmentId, sectionIds);
  const present = new Set((await tx.sectionCalendarAssignment.findMany({ where: { calendarId: calendar.id, sectionId: { in: sections.map((s) => s.id) } }, select: { sectionId: true } })).map((a) => a.sectionId));
  for (const section of sections.filter((s) => !present.has(s.id))) {
    if (!section.isActive) throw AppError.validation(`${sectionLabel(section)} is inactive and cannot be added`);
    await tx.sectionCalendarAssignment.create({ data: { calendarId: calendar.id, sectionId: section.id } });
    await recordAudit(tx, {
      actor: auditActor(actor),
      action: "SCHEDULE_SECTION_DATES_CREATED",
      targetType: "SCHEDULE",
      targetId: calendar.id,
      targetLabel: sectionLabel(section),
      summary: `Added ${sectionLabel(section)} to the ${calendar.academicYear} semester ${calendar.semester} calendar with the default dates`,
      changes: { sectionId: section.id, startDate: isoDate(calendar.startDate), endDate: isoDate(calendar.endDate), custom: false },
    });
  }
}

/** Sections shown for a calendar: those on it plus those with lecture plans for its year and semester. */
export async function buildSectionDatesView(db: Db, calendarId: string): Promise<SectionDatesView> {
  const calendar = await db.semesterCalendar.findUnique({ where: { id: calendarId }, include: { sections: { include: { section: { select: sectionSelect } } } } });
  if (!calendar) throw AppError.notFound("Semester calendar not found");
  const planned = await db.subjectLecturePlan.findMany({
    where: { academicYear: calendar.academicYear, semester: calendar.semester, subject: { departmentId: calendar.departmentId } },
    select: { section: { select: sectionSelect } },
    distinct: ["sectionId"],
  });

  const rows = new Map<string, SectionDatesRow>();
  const order = new Map<string, string>();
  const add = (section: (typeof planned)[number]["section"], override: { startDateOverride: Date | null; endDateOverride: Date | null; weeklyMode: "INHERIT" | "CUSTOM" } | null) => {
    const dates = effectiveDates(calendar, override);
    rows.set(section.id, {
      sectionId: section.id,
      sectionName: section.name,
      programLabel: programYear(section.program.code, section.admissionYear),
      startDate: dates.startDate,
      endDate: dates.endDate,
      startOverride: override?.startDateOverride ? isoDate(override.startDateOverride) : null,
      endOverride: override?.endDateOverride ? isoDate(override.endDateOverride) : null,
      custom: dates.custom,
      weeklyMode: override?.weeklyMode ?? "INHERIT",
    });
    order.set(section.id, sectionLabel(section));
  };
  for (const p of planned) add(p.section, null);
  for (const a of calendar.sections) add(a.section, a);

  const others = await db.section.findMany({
    where: { isActive: true, program: { departmentId: calendar.departmentId }, id: { notIn: [...rows.keys()] } },
    select: sectionSelect,
  });
  return {
    calendarId: calendar.id,
    defaultStartDate: isoDate(calendar.startDate),
    defaultEndDate: isoDate(calendar.endDate),
    sections: [...rows.values()].sort((a, b) => (order.get(a.sectionId) ?? "").localeCompare(order.get(b.sectionId) ?? "")),
    available: others.map((s) => ({ sectionId: s.id, label: sectionLabel(s) })).sort((a, b) => a.label.localeCompare(b.label)),
  };
}

export async function getSectionDates(actor: Actor, calendarId: string): Promise<SectionDatesView> {
  const calendar = await prisma.semesterCalendar.findUnique({ where: { id: calendarId }, select: { departmentId: true } });
  if (!calendar) throw AppError.notFound("Semester calendar not found");
  // Section date configuration is scheduler working material, like drafts.
  await authorizeDepartmentWrite(actor, "VIEW", calendar.departmentId);
  return buildSectionDatesView(prisma, calendarId);
}

/**
 * Sets (or clears) the semester date overrides of one or more sections of a calendar. A null date inherits the
 * calendar default. Existing lectures are never moved or cancelled: when scheduled lectures would fall outside
 * the new dates the coordinator must acknowledge the impact first, and those lectures stay as they are.
 */
export async function saveSectionDates(actor: Actor, calendarId: string, input: SectionDatesInput): Promise<SectionDatesResult> {
  const head = await prisma.semesterCalendar.findUnique({ where: { id: calendarId }, select: { departmentId: true } });
  if (!head) throw AppError.notFound("Semester calendar not found");
  await authorizeDepartmentWrite(actor, "EDIT", head.departmentId);

  const impact = await prisma.$transaction(async (tx) => {
    await lockSchedule(tx);
    const calendar = await tx.semesterCalendar.findUniqueOrThrow({ where: { id: calendarId } });
    assertCalendarEditable(actor, calendar.status);
    const sections = await loadDepartmentSections(tx, calendar.departmentId, input.sectionIds);
    const existing = new Map((await tx.sectionCalendarAssignment.findMany({ where: { calendarId, sectionId: { in: sections.map((s) => s.id) } } })).map((a) => [a.sectionId, a]));

    const next = { start: input.startDate ? toDbDate(input.startDate) : null, end: input.endDate ? toDbDate(input.endDate) : null };
    const target = effectiveDates(calendar, { startDateOverride: next.start, endDateOverride: next.end });
    validateRange(target.startDate, target.endDate, "Section dates");
    const ranges = new Map(sections.map((s) => [s.id, { startDate: target.startDate, endDate: target.endDate }]));
    const found = await computeImpact(tx, calendarId, ranges);
    if (found.scheduled > 0 && !input.acknowledgeImpact) throw impactError(found);

    for (const section of sections) {
      const before = existing.get(section.id);
      const had = before ? effectiveDates(calendar, before) : null;
      const unchanged = before && before.startDateOverride?.getTime() === next.start?.getTime() && before.endDateOverride?.getTime() === next.end?.getTime();
      if (unchanged) continue;
      if (!before && !section.isActive) throw AppError.validation(`${sectionLabel(section)} is inactive and cannot be added`);
      await tx.sectionCalendarAssignment.upsert({
        where: { calendarId_sectionId: { calendarId, sectionId: section.id } },
        create: { calendarId, sectionId: section.id, startDateOverride: next.start, endDateOverride: next.end },
        update: { startDateOverride: next.start, endDateOverride: next.end },
      });
      const reset = !!before && !next.start && !next.end;
      await recordAudit(tx, {
        actor: auditActor(actor),
        action: !before ? "SCHEDULE_SECTION_DATES_CREATED" : reset ? "SCHEDULE_SECTION_DATES_RESET" : "SCHEDULE_SECTION_DATES_UPDATED",
        targetType: "SCHEDULE",
        targetId: calendarId,
        targetLabel: sectionLabel(section),
        summary: !before
          ? `Set semester dates of ${sectionLabel(section)} to ${target.startDate} – ${target.endDate}${target.custom ? "" : " (default)"}`
          : reset
            ? `Reset semester dates of ${sectionLabel(section)} to the calendar default`
            : `Changed semester dates of ${sectionLabel(section)} to ${target.startDate} – ${target.endDate}`,
        changes: {
          sectionId: section.id,
          from: had ? { startDate: had.startDate, endDate: had.endDate, custom: had.custom } : null,
          to: { startDate: target.startDate, endDate: target.endDate, custom: target.custom },
          acknowledgedImpact: found.scheduled > 0 ? found.scheduled : undefined,
        },
      });
    }
    return found;
  });
  return { view: await buildSectionDatesView(prisma, calendarId), impact };
}
