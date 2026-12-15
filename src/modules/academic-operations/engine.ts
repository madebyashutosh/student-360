/**
 * Pure, deterministic scheduling engine. No database or clock access: every input is explicit, so the
 * same input always yields the same timetable. Dates are ISO `YYYY-MM-DD` strings, times are minutes
 * after midnight.
 */

export type LectureTypeValue = "THEORY" | "PRACTICAL";
export type SlotPatternValue = "ANY" | LectureTypeValue;

export interface SlotDef {
  id: string;
  startMinutes: number;
  endMinutes: number;
}

export interface WeeklyCell {
  weekday: number;
  slotId: string;
  pattern: SlotPatternValue;
}

export interface HolidayDef {
  name: string;
  startDate: string;
  endDate: string;
}

export interface DateRange {
  startDate: string;
  endDate: string;
}

export interface CalendarInput {
  /** Outer bounds: every date any section may use. Equals the default dates when no section overrides them. */
  startDate: string;
  endDate: string;
  /** The calendar's own default dates. Sections without a window are limited to these; absent means the outer bounds. */
  defaultRange?: DateRange;
  /** Effective dates of sections that override the defaults, by section id. */
  sectionWindows?: Record<string, DateRange>;
  /** 0 = Sunday ... 6 = Saturday. */
  workingDays: number[];
  slots: SlotDef[];
  weekly: WeeklyCell[];
  holidays: HolidayDef[];
}

/** A concrete lecture opportunity: one slot on one date. */
export interface Instance {
  date: string;
  slotId: string;
  startMinutes: number;
  endMinutes: number;
  pattern: SlotPatternValue;
}

export interface BusyInterval {
  date: string;
  startMinutes: number;
  endMinutes: number;
  facultyId?: string | null;
  sectionId?: string | null;
  roomId?: string | null;
}

export interface Position {
  date: string;
  startMinutes: number;
  endMinutes: number;
}

export interface PlanSessionInput {
  id: string;
  sequence: number;
  type: LectureTypeValue;
}

export interface PlanInput {
  planId: string;
  subjectId: string;
  subjectLabel: string;
  sectionId: string;
  facultyId: string;
  theoryRoomId: string | null;
  practicalRoomId: string | null;
  /** Sessions still to place, any order. */
  sessions: PlanSessionInput[];
  /** New sessions must start after this (the latest earlier-sequence session already scheduled). */
  after?: Position | null;
}

export interface Placement {
  plannedSessionId: string;
  planId: string;
  sequence: number;
  type: LectureTypeValue;
  date: string;
  slotId: string;
  startMinutes: number;
  endMinutes: number;
  roomId: string | null;
  facultyId: string;
  sectionId: string;
}

export type UnscheduledReason = "NO_CAPACITY" | "SEQUENCE_BLOCKED";

export interface UnscheduledItem {
  plannedSessionId: string;
  planId: string;
  sequence: number;
  type: LectureTypeValue;
  reason: UnscheduledReason;
  message: string;
}

export type ConflictKind = "FACULTY" | "SECTION" | "ROOM" | "HOLIDAY" | "CALENDAR" | "PATTERN";

export interface Conflict {
  kind: ConflictKind;
  date: string;
  startMinutes: number;
  message: string;
  plannedSessionId?: string;
}

export interface SubjectDistribution {
  planId: string;
  subjectId: string;
  subjectLabel: string;
  sectionId: string;
  required: number;
  scheduled: number;
  unscheduled: number;
  theoryScheduled: number;
  practicalScheduled: number;
  firstDate: string | null;
  lastDate: string | null;
  /** Sessions placed per ISO week (Monday start), keyed by the Monday's date. */
  perWeek: Record<string, number>;
}

export interface GenerationReport {
  totals: {
    required: number;
    scheduled: number;
    unscheduled: number;
    requiredTheory: number;
    requiredPractical: number;
    scheduledTheory: number;
    scheduledPractical: number;
  };
  capacity: {
    availableInstances: number;
    theoryOnly: number;
    practicalOnly: number;
    any: number;
    /** Dates inside the semester dropped for holidays / vacations / non-working days. */
    excludedHolidayDates: number;
  };
  /** Candidate slots passed over because of an existing booking. */
  skipped: { faculty: number; section: number; room: number };
  conflicts: Conflict[];
  unscheduled: UnscheduledItem[];
  perSubject: SubjectDistribution[];
  warnings: string[];
}

export interface GenerateInput {
  calendar: CalendarInput;
  plans: PlanInput[];
  /** Existing bookings (published sessions) that must not be clashed with. */
  busy: BusyInterval[];
  /** Nothing is placed before this date. Defaults to the calendar start. */
  fromDate?: string;
}

export interface GenerateResult {
  placements: Placement[];
  unscheduled: UnscheduledItem[];
  report: GenerationReport;
}

// ---------------------------------------------------------------------------------------------
// Dates
// ---------------------------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

export const toUtc = (iso: string): number => Date.parse(`${iso}T00:00:00.000Z`);
export const fromUtc = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
export const addDays = (iso: string, days: number): string => fromUtc(toUtc(iso) + days * DAY_MS);
export const weekdayOf = (iso: string): number => new Date(toUtc(iso)).getUTCDay();
export const diffDays = (a: string, b: string): number => Math.round((toUtc(b) - toUtc(a)) / DAY_MS);

/** Monday of the week containing the date. */
export function weekStart(iso: string): string {
  const offset = (weekdayOf(iso) + 6) % 7;
  return addDays(iso, -offset);
}

export const minutesToTime = (m: number): string =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function timeToMinutes(value: string): number {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}

// ---------------------------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------------------------

export function isHoliday(calendar: Pick<CalendarInput, "holidays">, date: string): HolidayDef | undefined {
  return calendar.holidays.find((h) => h.startDate <= date && date <= h.endDate);
}

/** Effective semester dates of a section: its own window, otherwise the calendar default. */
export function sectionRange(calendar: Pick<CalendarInput, "startDate" | "endDate" | "defaultRange" | "sectionWindows">, sectionId: string | null | undefined): DateRange {
  return (sectionId ? calendar.sectionWindows?.[sectionId] : undefined) ?? calendar.defaultRange ?? { startDate: calendar.startDate, endDate: calendar.endDate };
}

/** Why a date cannot host lectures, or null when it can. */
export function dateBlockReason(calendar: CalendarInput, date: string): string | null {
  if (date < calendar.startDate || date > calendar.endDate) return "Outside the semester dates";
  if (!calendar.workingDays.includes(weekdayOf(date))) return "Not a working day";
  const holiday = isHoliday(calendar, date);
  return holiday ? `Holiday: ${holiday.name}` : null;
}

/** All lecture opportunities of the calendar, ordered by date then start time. */
export function enumerateInstances(calendar: CalendarInput): { instances: Instance[]; excludedHolidayDates: number } {
  const slots = new Map(calendar.slots.map((s) => [s.id, s]));
  const byDay = new Map<number, Instance[]>();
  for (const cell of calendar.weekly) {
    const slot = slots.get(cell.slotId);
    if (!slot) continue;
    const list = byDay.get(cell.weekday) ?? [];
    list.push({ date: "", slotId: slot.id, startMinutes: slot.startMinutes, endMinutes: slot.endMinutes, pattern: cell.pattern });
    byDay.set(cell.weekday, list);
  }
  for (const list of byDay.values()) list.sort((a, b) => a.startMinutes - b.startMinutes || a.slotId.localeCompare(b.slotId));

  const instances: Instance[] = [];
  let excludedHolidayDates = 0;
  for (let d = calendar.startDate; d <= calendar.endDate; d = addDays(d, 1)) {
    const weekday = weekdayOf(d);
    if (!calendar.workingDays.includes(weekday)) continue;
    if (isHoliday(calendar, d)) {
      if ((byDay.get(weekday) ?? []).length > 0) excludedHolidayDates++;
      continue;
    }
    for (const base of byDay.get(weekday) ?? []) instances.push({ ...base, date: d });
  }
  return { instances, excludedHolidayDates };
}

export const patternAccepts = (pattern: SlotPatternValue, type: LectureTypeValue): boolean => pattern === "ANY" || pattern === type;

// ---------------------------------------------------------------------------------------------
// Busy index
// ---------------------------------------------------------------------------------------------

export type BusyKind = "FACULTY" | "SECTION" | "ROOM";

const overlaps = (a: { startMinutes: number; endMinutes: number }, b: { startMinutes: number; endMinutes: number }) =>
  a.startMinutes < b.endMinutes && b.startMinutes < a.endMinutes;

export class BusyIndex {
  private readonly byDate = new Map<string, BusyInterval[]>();

  constructor(initial: BusyInterval[] = []) {
    for (const interval of initial) this.add(interval);
  }

  add(interval: BusyInterval): void {
    const list = this.byDate.get(interval.date) ?? [];
    list.push(interval);
    this.byDate.set(interval.date, list);
  }

  /** First resource clash for the given booking, or null when it is free. */
  clash(
    booking: { date: string; startMinutes: number; endMinutes: number; facultyId?: string | null; sectionId?: string | null; roomId?: string | null },
  ): BusyKind | null {
    for (const other of this.byDate.get(booking.date) ?? []) {
      if (!overlaps(booking, other)) continue;
      if (booking.facultyId && other.facultyId === booking.facultyId) return "FACULTY";
      if (booking.sectionId && other.sectionId === booking.sectionId) return "SECTION";
      if (booking.roomId && other.roomId === booking.roomId) return "ROOM";
    }
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Placement
// ---------------------------------------------------------------------------------------------

/** Chronological order of instances / positions. */
const cmp = (a: { date: string; startMinutes: number }, b: { date: string; startMinutes: number }) =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : a.startMinutes - b.startMinutes;

/** Strictly after: the same day is allowed when the slot starts at or after the previous one ends. */
export function isAfter(instance: { date: string; startMinutes: number }, prev: Position | null | undefined): boolean {
  if (!prev) return true;
  if (instance.date !== prev.date) return instance.date > prev.date;
  return instance.startMinutes >= prev.endMinutes;
}

const roomFor = (plan: PlanInput, type: LectureTypeValue) => (type === "THEORY" ? plan.theoryRoomId : plan.practicalRoomId);

interface Finder {
  /** Earliest instance on/after `minDate`, after `prev`, optionally before `before`, free of clashes, inside the plan's section dates. */
  find(plan: PlanInput, type: LectureTypeValue, prev: Position | null, minDate: string, before?: Position | null): Instance | null;
}

/** Lower bound on the instance list: first index whose date is >= `date`. */
function lowerBound(instances: Instance[], date: string): number {
  let lo = 0;
  let hi = instances.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (instances[mid].date < date) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function makeFinder(calendar: CalendarInput, instances: Instance[], busy: BusyIndex, skipped: GenerationReport["skipped"]): Finder {
  return {
    find(plan, type, prev, minDate, before) {
      const range = sectionRange(calendar, plan.sectionId);
      const earliest = prev && prev.date > minDate ? prev.date : minDate;
      const start = lowerBound(instances, earliest > range.startDate ? earliest : range.startDate);
      const roomId = roomFor(plan, type);
      for (let i = start; i < instances.length; i++) {
        const inst = instances[i];
        if (inst.date > range.endDate) return null;
        if (before && cmp(inst, before) >= 0) return null;
        if (!patternAccepts(inst.pattern, type) || !isAfter(inst, prev)) continue;
        const clash = busy.clash({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId });
        if (clash) {
          skipped[clash === "FACULTY" ? "faculty" : clash === "SECTION" ? "section" : "room"]++;
          continue;
        }
        return inst;
      }
      return null;
    },
  };
}

function toPlacement(plan: PlanInput, session: PlanSessionInput, inst: Instance): Placement {
  return {
    plannedSessionId: session.id,
    planId: plan.planId,
    sequence: session.sequence,
    type: session.type,
    date: inst.date,
    slotId: inst.slotId,
    startMinutes: inst.startMinutes,
    endMinutes: inst.endMinutes,
    roomId: roomFor(plan, session.type),
    facultyId: plan.facultyId,
    sectionId: plan.sectionId,
  };
}

const unscheduledItem = (plan: PlanInput, s: PlanSessionInput, reason: UnscheduledReason): UnscheduledItem => ({
  plannedSessionId: s.id,
  planId: plan.planId,
  sequence: s.sequence,
  type: s.type,
  reason,
  message:
    reason === "SEQUENCE_BLOCKED"
      ? `${plan.subjectLabel} #${s.sequence}: an earlier session could not be placed, so the topic order cannot be kept`
      : `${plan.subjectLabel} #${s.sequence} (${s.type === "THEORY" ? "T" : "P"}): no free compatible slot left in the semester`,
});

/** Deterministic plan order: biggest curricula first so scarce slots are claimed fairly, then stable ids. */
const planOrder = (a: PlanInput, b: PlanInput) => b.sessions.length - a.sessions.length || a.planId.localeCompare(b.planId);

interface PassResult {
  placements: Placement[];
  unscheduled: UnscheduledItem[];
  skipped: GenerationReport["skipped"];
}

function runPass(input: GenerateInput, instances: Instance[], from: string, spread: boolean): PassResult {
  const busy = new BusyIndex(input.busy);
  const skipped = { faculty: 0, section: 0, room: 0 };
  const finder = makeFinder(input.calendar, instances, busy, skipped);
  const placements: Placement[] = [];
  const unscheduled: UnscheduledItem[] = [];

  for (const plan of [...input.plans].sort(planOrder)) {
    // Each section spreads its sessions over its own semester window.
    const range = sectionRange(input.calendar, plan.sectionId);
    const planFrom = from > range.startDate ? from : range.startDate;
    const spanDays = Math.max(diffDays(planFrom, range.endDate), 1);
    const sessions = [...plan.sessions].sort((a, b) => a.sequence - b.sequence);
    let prev: Position | null = plan.after ?? null;
    let blocked = false;
    sessions.forEach((session, index) => {
      if (blocked) {
        unscheduled.push(unscheduledItem(plan, session, "SEQUENCE_BLOCKED"));
        return;
      }
      const target = spread ? addDays(planFrom, Math.floor((index * spanDays) / sessions.length)) : planFrom;
      let inst = finder.find(plan, session.type, prev, target);
      // The even spread is a preference; capacity always wins.
      if (!inst && spread) inst = finder.find(plan, session.type, prev, planFrom);
      if (!inst) {
        unscheduled.push(unscheduledItem(plan, session, "NO_CAPACITY"));
        blocked = true;
        return;
      }
      const placement = toPlacement(plan, session, inst);
      busy.add({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId: placement.roomId });
      placements.push(placement);
      prev = inst;
    });
  }
  return { placements, unscheduled, skipped };
}

/** Independent validation of placements against the calendar and each other. Used for previews and before publishing. */
export function findConflicts(
  calendar: CalendarInput,
  placements: Pick<Placement, "plannedSessionId" | "type" | "date" | "slotId" | "startMinutes" | "endMinutes" | "roomId" | "facultyId" | "sectionId">[],
  busy: BusyInterval[] = [],
): Conflict[] {
  const conflicts: Conflict[] = [];
  const weekly = new Map(calendar.weekly.map((c) => [`${c.weekday}|${c.slotId}`, c.pattern]));
  const index = new BusyIndex(busy);
  const sorted = [...placements].sort((a, b) => cmp(a, b) || a.plannedSessionId.localeCompare(b.plannedSessionId));
  for (const p of sorted) {
    const base = { date: p.date, startMinutes: p.startMinutes, plannedSessionId: p.plannedSessionId };
    const range = sectionRange(calendar, p.sectionId);
    if (p.date < range.startDate || p.date > range.endDate) {
      const own = p.sectionId && calendar.sectionWindows?.[p.sectionId];
      conflicts.push({ ...base, kind: "CALENDAR", message: own ? `${p.date} is outside this section's semester dates (${range.startDate} to ${range.endDate})` : `${p.date} is outside the semester dates` });
    } else if (!calendar.workingDays.includes(weekdayOf(p.date))) {
      conflicts.push({ ...base, kind: "CALENDAR", message: `${p.date} is not a working day` });
    }
    const holiday = isHoliday(calendar, p.date);
    if (holiday) conflicts.push({ ...base, kind: "HOLIDAY", message: `${p.date} falls on ${holiday.name}` });
    const pattern = weekly.get(`${weekdayOf(p.date)}|${p.slotId}`);
    if (!pattern || !patternAccepts(pattern, p.type)) {
      conflicts.push({ ...base, kind: "PATTERN", message: `The slot on ${p.date} does not host ${p.type === "THEORY" ? "theory" : "practical"} sessions` });
    }
    const clash = index.clash(p);
    if (clash) {
      const label = clash === "FACULTY" ? "Faculty" : clash === "SECTION" ? "Section" : "Room / lab";
      conflicts.push({ ...base, kind: clash, message: `${label} is already booked on ${p.date} at ${minutesToTime(p.startMinutes)}` });
    }
    index.add(p);
  }
  return conflicts;
}

function buildReport(input: GenerateInput, instances: Instance[], excluded: number, pass: PassResult): GenerationReport {
  const perSubject: SubjectDistribution[] = [...input.plans].sort(planOrder).map((plan) => {
    const placed = pass.placements.filter((p) => p.planId === plan.planId);
    const perWeek: Record<string, number> = {};
    for (const p of placed) perWeek[weekStart(p.date)] = (perWeek[weekStart(p.date)] ?? 0) + 1;
    const dates = placed.map((p) => p.date).sort();
    return {
      planId: plan.planId,
      subjectId: plan.subjectId,
      subjectLabel: plan.subjectLabel,
      sectionId: plan.sectionId,
      required: plan.sessions.length,
      scheduled: placed.length,
      unscheduled: plan.sessions.length - placed.length,
      theoryScheduled: placed.filter((p) => p.type === "THEORY").length,
      practicalScheduled: placed.filter((p) => p.type === "PRACTICAL").length,
      firstDate: dates[0] ?? null,
      lastDate: dates[dates.length - 1] ?? null,
      perWeek,
    };
  });

  const all = input.plans.flatMap((p) => p.sessions);
  const requiredTheory = all.filter((s) => s.type === "THEORY").length;
  const requiredPractical = all.length - requiredTheory;
  const scheduledTheory = pass.placements.filter((p) => p.type === "THEORY").length;

  const warnings: string[] = [];
  const shortT = pass.unscheduled.filter((u) => u.type === "THEORY").length;
  const shortP = pass.unscheduled.length - shortT;
  if (pass.unscheduled.length > 0) {
    warnings.push(
      `${pass.unscheduled.length} of ${all.length} planned lectures could not be scheduled (${shortT} theory, ${shortP} practical). Add slots, extend the semester or reduce the plan.`,
    );
  }
  if (instances.length === 0) warnings.push("The calendar has no available lecture slots. Configure working days and the weekly slot grid.");

  return {
    totals: {
      required: all.length,
      scheduled: pass.placements.length,
      unscheduled: pass.unscheduled.length,
      requiredTheory,
      requiredPractical,
      scheduledTheory,
      scheduledPractical: pass.placements.length - scheduledTheory,
    },
    capacity: {
      availableInstances: instances.length,
      theoryOnly: instances.filter((i) => i.pattern === "THEORY").length,
      practicalOnly: instances.filter((i) => i.pattern === "PRACTICAL").length,
      any: instances.filter((i) => i.pattern === "ANY").length,
      excludedHolidayDates: excluded,
    },
    skipped: pass.skipped,
    conflicts: findConflicts(input.calendar, pass.placements, input.busy),
    unscheduled: pass.unscheduled,
    perSubject,
    warnings,
  };
}

/**
 * Places every planned session of every plan. Sessions of one plan keep their sequence, avoid faculty,
 * section and room clashes, and are spread across the semester. If an even spread would leave more
 * sessions unplaced than a compact one, the compact result wins: capacity is never traded for evenness.
 */
export function generateTimetable(input: GenerateInput): GenerateResult {
  const { instances, excludedHolidayDates } = enumerateInstances(input.calendar);
  const from = input.fromDate && input.fromDate > input.calendar.startDate ? input.fromDate : input.calendar.startDate;
  const usable = instances.filter((i) => i.date >= from);

  const spread = runPass(input, usable, from, true);
  const compact = spread.unscheduled.length > 0 ? runPass(input, usable, from, false) : spread;
  const pass = compact.unscheduled.length < spread.unscheduled.length ? compact : spread;

  const placements = [...pass.placements].sort((a, b) => cmp(a, b) || a.plannedSessionId.localeCompare(b.plannedSessionId));
  return { placements, unscheduled: pass.unscheduled, report: buildReport(input, usable, excludedHolidayDates, pass) };
}

// ---------------------------------------------------------------------------------------------
// Re-planning one subject after a change
// ---------------------------------------------------------------------------------------------

export interface ReplanItem {
  id: string;
  sequence: number;
  type: LectureTypeValue;
  /** FIXED: completed or past, never touched. MOVABLE: scheduled and may shift. UNSCHEDULED: needs a slot. */
  state: "FIXED" | "MOVABLE" | "UNSCHEDULED";
  position?: { date: string; slotId: string; startMinutes: number; endMinutes: number };
}

export interface ReplanInput {
  calendar: CalendarInput;
  plan: Omit<PlanInput, "sessions" | "after">;
  items: ReplanItem[];
  /** Bookings of everything else, excluding this plan's MOVABLE items. */
  busy: BusyInterval[];
  fromDate: string;
  /** When false, no scheduled session may move: gaps are only filled by free slots. */
  allowShift: boolean;
}

export interface ReplanChange {
  plannedSessionId: string;
  kind: "NEW" | "MOVED";
  from: { date: string; startMinutes: number; endMinutes: number } | null;
  to: Placement;
}

export interface ReplanResult {
  changes: ReplanChange[];
  unplaced: UnscheduledItem[];
  /** Number of already-scheduled sessions that had to move. */
  shifted: number;
}

function replanPass(input: ReplanInput, instances: Instance[], freeMovable: boolean): ReplanResult & { skipped: number } {
  const plan: PlanInput = { ...input.plan, sessions: [] };
  const items = [...input.items].sort((a, b) => a.sequence - b.sequence);
  const busy = new BusyIndex(input.busy);
  const skipped = { faculty: 0, section: 0, room: 0 };
  const finder = makeFinder(input.calendar, instances, busy, skipped);

  const holdInPlace = (item: ReplanItem) => {
    const pos = item.position!;
    busy.add({ ...pos, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId: roomFor(plan, item.type) });
  };
  for (const item of items) {
    const held = item.state === "FIXED" || (item.state === "MOVABLE" && !freeMovable);
    if (held && item.position) holdInPlace(item);
  }

  const changes: ReplanChange[] = [];
  const unplaced: UnscheduledItem[] = [];
  let prev: Position | null = null;
  let blocked = false;

  items.forEach((item, idx) => {
    const session: PlanSessionInput = { id: item.id, sequence: item.sequence, type: item.type };
    if (item.state === "FIXED") {
      if (item.position) prev = item.position;
      return;
    }
    if (blocked) {
      unplaced.push(unscheduledItem(plan, session, "SEQUENCE_BLOCKED"));
      return;
    }
    const currentlyOk = item.state === "MOVABLE" && item.position && isAfter(item.position, prev);
    if (currentlyOk) {
      // Keep it where it is: shifting is only for sessions the gap actually pushes.
      if (freeMovable) holdInPlace(item);
      prev = item.position!;
      return;
    }

    let before: Position | null = null;
    if (!input.allowShift) {
      // Without shifting the new slot must come before the next scheduled session of the subject.
      for (let j = idx + 1; j < items.length; j++) {
        if (items[j].position) {
          before = items[j].position!;
          break;
        }
      }
    }
    const inst = item.state === "MOVABLE" && !input.allowShift ? null : finder.find(plan, item.type, prev, input.fromDate, before);
    if (!inst) {
      unplaced.push(unscheduledItem(plan, session, before ? "SEQUENCE_BLOCKED" : "NO_CAPACITY"));
      blocked = input.allowShift;
      return;
    }
    const placement = toPlacement(plan, session, inst);
    busy.add({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId: placement.roomId });
    changes.push({
      plannedSessionId: item.id,
      kind: item.state === "MOVABLE" ? "MOVED" : "NEW",
      from: item.position ? { date: item.position.date, startMinutes: item.position.startMinutes, endMinutes: item.position.endMinutes } : null,
      to: placement,
    });
    prev = inst;
  });

  return {
    changes,
    unplaced,
    shifted: changes.filter((c) => c.kind === "MOVED").length,
    skipped: skipped.faculty + skipped.section + skipped.room,
  };
}

/**
 * Fills the gap left by a cancelled or newly added session while preserving topic order. It first tries to
 * use free slots only; when shifting is allowed it also tries sliding later sessions and keeps whichever
 * option places more sessions, then moves fewer. Sessions that still sit after their predecessor never move.
 */
export function replanPlan(input: ReplanInput): ReplanResult {
  const { instances } = enumerateInstances(input.calendar);
  const usable = instances.filter((i) => i.date >= input.fromDate);
  const noShift = replanPass({ ...input, allowShift: false }, usable, false);
  if (!input.allowShift) return noShift;
  const shift = replanPass(input, usable, true);
  const better =
    shift.unplaced.length < noShift.unplaced.length ||
    (shift.unplaced.length === noShift.unplaced.length && shift.shifted < noShift.shifted);
  return better ? shift : noShift;
}

/** First free instance for a single booking, used to propose a replacement slot. */
export function proposeSlot(
  calendar: CalendarInput,
  booking: { type: LectureTypeValue; facultyId: string; sectionId: string; roomId: string | null },
  busy: BusyInterval[],
  fromDate: string,
  after?: Position | null,
  before?: Position | null,
): Instance | null {
  const { instances } = enumerateInstances(calendar);
  const usable = instances.filter((i) => i.date >= fromDate);
  const skipped = { faculty: 0, section: 0, room: 0 };
  const finder = makeFinder(calendar, usable, new BusyIndex(busy), skipped);
  const plan: PlanInput = {
    planId: "",
    subjectId: "",
    subjectLabel: "",
    sectionId: booking.sectionId,
    facultyId: booking.facultyId,
    theoryRoomId: booking.roomId,
    practicalRoomId: booking.roomId,
    sessions: [],
  };
  return finder.find(plan, booking.type, after ?? null, fromDate, before);
}
