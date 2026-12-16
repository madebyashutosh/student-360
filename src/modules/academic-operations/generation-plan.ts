import type { Prisma } from "@/generated/prisma/client";
import { DEFAULT_SOFT, generateTimetable, type GenerateResult, type PlanInput, type Position, type SoftConstraints } from "./engine";
import { LIVE_STATUSES, loadBusy, toCalendarInput, type CalendarRow, type Db } from "./data";
import { isoDate, todayIso } from "./shared";
import type { BusyInterval, CalendarInput } from "./engine";

export const posKey = (p: { date: string; startMinutes: number }) => `${p.date}|${String(p.startMinutes).padStart(5, "0")}`;

// Scope ---------------------------------------------------------------------------------------

/** The sections a generation is for; null is the whole department calendar (every draft made before sections existed). */
export function scopeOf(g: { sectionId: string | null; params: Prisma.JsonValue }): string[] | null {
  const listed = typeof g.params === "object" && g.params !== null && !Array.isArray(g.params) ? g.params.sectionIds : null;
  if (Array.isArray(listed) && listed.every((x): x is string => typeof x === "string") && listed.length) return [...listed].sort();
  return g.sectionId ? [g.sectionId] : null;
}

export const scopeKey = (scope: string[] | null): string => (scope ? [...scope].sort().join(",") : "ALL");

/** Two scopes overlap when either is the whole department or they share a section. */
export const scopesOverlap = (a: string[] | null, b: string[] | null): boolean => a === null || b === null || a.some((id) => b.includes(id));

// Plans -------------------------------------------------------------------------------------------

export interface PlanScope {
  planIds?: string[];
  sectionIds?: string[] | null;
}

/** Plans of the calendar's department, academic year and semester (optionally narrowed) that still have sessions without a live lecture. */
export async function loadPlanInputs(db: Db, calendar: { departmentId: string; academicYear: string; semester: number }, scope: PlanScope = {}) {
  const plans = await db.subjectLecturePlan.findMany({
    where: {
      academicYear: calendar.academicYear,
      semester: calendar.semester,
      subject: { departmentId: calendar.departmentId },
      ...(scope.planIds?.length ? { id: { in: scope.planIds } } : {}),
      ...(scope.sectionIds?.length ? { sectionId: { in: scope.sectionIds } } : {}),
    },
    include: {
      subject: { select: { code: true } },
      section: { select: { name: true } },
      sessions: { orderBy: { sequence: "asc" }, include: { lectures: { where: { status: { in: [...LIVE_STATUSES] }, kind: "BASELINE" }, select: { date: true, startMinutes: true, endMinutes: true } } } },
    },
    orderBy: [{ subject: { code: "asc" } }, { section: { name: "asc" } }],
  });

  const inputs: PlanInput[] = [];
  for (const plan of plans) {
    const open = plan.sessions.filter((s) => s.lectures.length === 0);
    if (!open.length) continue;
    const firstOpen = open[0].sequence;
    const earlier = plan.sessions
      .filter((s) => s.sequence < firstOpen)
      .flatMap((s) => s.lectures.map((l) => ({ date: isoDate(l.date), startMinutes: l.startMinutes, endMinutes: l.endMinutes })));
    const after: Position | null = earlier.sort((a, b) => posKey(b).localeCompare(posKey(a)))[0] ?? null;
    inputs.push({
      planId: plan.id,
      subjectId: plan.subjectId,
      subjectLabel: `${plan.subject.code} · ${plan.section.name}`,
      sectionId: plan.sectionId,
      facultyId: plan.facultyId,
      theoryRoomId: plan.theoryRoomId,
      practicalRoomId: plan.practicalRoomId,
      sessions: open.map((s) => ({ id: s.id, sequence: s.sequence, type: s.type, durationMinutes: s.durationMinutes })),
      after,
    });
  }
  return { plans, inputs };
}

export interface GenerationRun {
  planCount: number;
  inputs: PlanInput[];
  calendarInput: CalendarInput;
  busy: BusyInterval[];
  fromDate: string;
  result: GenerateResult;
}

/**
 * The one place a timetable is computed. Generating a draft and the readiness dry run both call it with the same
 * options, so the forecast is exactly what generation would produce. Nothing is saved.
 */
export async function planGeneration(
  db: Db,
  calendar: CalendarRow,
  options: PlanScope & { fromDate?: string; softPreferences?: boolean; soft?: SoftConstraints; enforceDuration?: boolean; exclude?: Set<string> },
): Promise<GenerationRun & { plans: Awaited<ReturnType<typeof loadPlanInputs>>["plans"] }> {
  const { plans, inputs: all } = await loadPlanInputs(db, calendar, options);
  const inputs = options.exclude ? all.filter((p) => !options.exclude?.has(p.planId)) : all;
  const calendarInput = toCalendarInput(calendar);
  const busy = await loadBusy(db, { start: calendarInput.startDate, end: calendarInput.endDate });
  const today = todayIso();
  const fromDate = options.fromDate && options.fromDate > today ? options.fromDate : today;
  const soft = options.soft ?? (options.softPreferences ? DEFAULT_SOFT : undefined);
  const result = generateTimetable({ calendar: calendarInput, plans: inputs, busy, fromDate, soft, enforceDuration: options.enforceDuration });
  return { plans, planCount: inputs.length, inputs, calendarInput, busy, fromDate, result };
}
