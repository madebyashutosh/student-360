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
  /** SPECIAL_WORKING marks a taught date instead of a day off; other kinds (or none) are days without lectures. */
  kind?: string;
  /** For SPECIAL_WORKING: the weekday whose weekly pattern the date follows. */
  followsWeekday?: number | null;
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
  /** Department-level default pattern. Sections without an entry in `sectionWeekly` follow it. */
  weekly: WeeklyCell[];
  /** Own weekly pattern of sections that are CUSTOM, by section id. An empty list means the section has no lectures. */
  sectionWeekly?: Record<string, WeeklyCell[]>;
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
  /** Planned teaching time in minutes. Only used when `enforceDuration` is on; it is informational otherwise. */
  durationMinutes?: number | null;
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

/** REMOVED_FROM_DRAFT: a coordinator took the session out of the draft; the reason is in `detail`. */
export type UnscheduledReason = "NO_CAPACITY" | "SEQUENCE_BLOCKED" | "REMOVED_FROM_DRAFT";

/** Why no slot was left for a session, in more detail than `reason`. */
export type UnscheduledCause =
  | "NO_SLOTS" // the section has no lecture opportunities in its semester dates
  | "NO_COMPATIBLE_SLOT" // slots exist, but none suits this Theory / Practical session (or is long enough) after the previous one
  | "SLOTS_EXHAUSTED" // no opportunity is left after the previous session
  | "FACULTY_BUSY" // compatible slots exist, but the faculty member is booked or unavailable in all of them
  | "SECTION_BUSY"
  | "ROOM_BUSY"
  | "SEQUENCE_BLOCKED"; // an earlier session could not be placed

export interface UnscheduledItem {
  plannedSessionId: string;
  planId: string;
  sequence: number;
  type: LectureTypeValue;
  reason: UnscheduledReason;
  message: string;
  /** Diagnosis added to `message`; never changes what is scheduled. */
  cause?: UnscheduledCause;
  detail?: string;
}

/**
 * Optional preferences. They only rank candidates that already satisfy every hard constraint, so they can make a timetable
 * nicer but never change what is feasible. Leaving `soft` out reproduces the plain engine exactly.
 */
export interface SoftConstraints {
  /** Preferred maximum lectures of one subject (plan) on one day. */
  maxSameSubjectPerDay?: number;
  /** How many days after the first feasible slot better-ranked slots are considered. 0 takes the first feasible slot. */
  spreadWindowDays?: number;
  weights?: Partial<SoftWeights>;
}

export interface SoftWeights {
  /** Cost of exceeding `maxSameSubjectPerDay`. */
  sameSubjectDay: number;
  /** Cost per idle lecture slot left between a section's lectures on one day. */
  gap: number;
  /** Cost per lecture the section already has that week (spreads the load across weeks). */
  weeklyBalance: number;
  /** Cost per day a slot is later than the first feasible one. */
  spread: number;
}

export const DEFAULT_SOFT_WEIGHTS: SoftWeights = { sameSubjectDay: 10, gap: 3, weeklyBalance: 2, spread: 1 };
/** What the generation service uses unless told otherwise. */
export const DEFAULT_SOFT: SoftConstraints = { maxSameSubjectPerDay: 1, spreadWindowDays: 7, weights: DEFAULT_SOFT_WEIGHTS };

export type SoftViolationKind = "SAME_SUBJECT_PER_DAY" | "GAP" | "WEEK_LOAD";

export interface SoftViolation {
  kind: SoftViolationKind;
  sectionId: string;
  planId?: string;
  date: string;
  message: string;
}

export interface SoftReport {
  applied: SoftConstraints;
  violations: SoftViolation[];
  /** The preferences were relaxed because honouring them would have left more lectures unscheduled. */
  relaxed: boolean;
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
  /** Present only when soft constraints were requested. */
  soft?: SoftReport;
}

export interface GenerateInput {
  calendar: CalendarInput;
  plans: PlanInput[];
  /** Existing bookings (published sessions) that must not be clashed with. */
  busy: BusyInterval[];
  /** Nothing is placed before this date. Defaults to the calendar start. */
  fromDate?: string;
  /** Optional preferences ranking feasible slots. Absent: the plain engine. */
  soft?: SoftConstraints;
  /** When true a session is only placed in a slot at least as long as its planned duration. Off by default. */
  enforceDuration?: boolean;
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

const isSpecial = (h: HolidayDef) => h.kind === "SPECIAL_WORKING";

export function isHoliday(calendar: Pick<CalendarInput, "holidays">, date: string): HolidayDef | undefined {
  return calendar.holidays.find((h) => !isSpecial(h) && h.startDate <= date && date <= h.endDate);
}

/** A date that is taught although it is a day off in the weekly pattern, if the calendar lists one for the date. */
export function specialDay(calendar: Pick<CalendarInput, "holidays">, date: string): HolidayDef | undefined {
  return calendar.holidays.find((h) => isSpecial(h) && h.startDate <= date && date <= h.endDate);
}

/**
 * The weekday whose weekly pattern applies to a date, or null when nothing is taught that day. A special working day
 * follows the weekday it names and takes precedence over the calendar's working days and holidays.
 */
export function patternWeekday(calendar: Pick<CalendarInput, "holidays" | "workingDays">, date: string): number | null {
  const special = specialDay(calendar, date);
  if (special) return special.followsWeekday ?? weekdayOf(date);
  const weekday = weekdayOf(date);
  return calendar.workingDays.includes(weekday) && !isHoliday(calendar, date) ? weekday : null;
}

/** The weekly cells a section uses: its own when it is CUSTOM, otherwise the calendar default. */
export const weeklyFor = (calendar: Pick<CalendarInput, "weekly" | "sectionWeekly">, sectionId?: string | null): WeeklyCell[] =>
  (sectionId ? calendar.sectionWeekly?.[sectionId] : undefined) ?? calendar.weekly;

/** Effective semester dates of a section: its own window, otherwise the calendar default. */
export function sectionRange(calendar: Pick<CalendarInput, "startDate" | "endDate" | "defaultRange" | "sectionWindows">, sectionId: string | null | undefined): DateRange {
  return (sectionId ? calendar.sectionWindows?.[sectionId] : undefined) ?? calendar.defaultRange ?? { startDate: calendar.startDate, endDate: calendar.endDate };
}

/** Why a date cannot host lectures, or null when it can. */
export function dateBlockReason(calendar: CalendarInput, date: string): string | null {
  if (date < calendar.startDate || date > calendar.endDate) return "Outside the semester dates";
  if (specialDay(calendar, date)) return null;
  if (!calendar.workingDays.includes(weekdayOf(date))) return "Not a working day";
  const holiday = isHoliday(calendar, date);
  return holiday ? `Holiday: ${holiday.name}` : null;
}

/** All lecture opportunities of a section (or the calendar default), ordered by date then start time. */
export function enumerateInstances(calendar: CalendarInput, sectionId?: string | null): { instances: Instance[]; excludedHolidayDates: number } {
  const slots = new Map(calendar.slots.map((s) => [s.id, s]));
  const byDay = new Map<number, Instance[]>();
  for (const cell of weeklyFor(calendar, sectionId)) {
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
    const weekday = patternWeekday(calendar, d);
    if (weekday === null) {
      if (calendar.workingDays.includes(weekdayOf(d)) && isHoliday(calendar, d) && (byDay.get(weekdayOf(d)) ?? []).length > 0) excludedHolidayDates++;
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

/**
 * Opportunities among `instances` that are still free for a section (and, when given, a faculty member), counted by what
 * they accept. Callers pass only the instances inside the dates they care about.
 */
export function freeCapacity(instances: Instance[], busy: BusyIndex, who: { sectionId: string; facultyId?: string }): { theoryOnly: number; practicalOnly: number; any: number } {
  const free = { theoryOnly: 0, practicalOnly: 0, any: 0 };
  for (const inst of instances) {
    if (busy.clash({ date: inst.date, startMinutes: inst.startMinutes, endMinutes: inst.endMinutes, sectionId: who.sectionId, ...(who.facultyId ? { facultyId: who.facultyId } : {}) }) !== null) continue;
    if (inst.pattern === "THEORY") free.theoryOnly++;
    else if (inst.pattern === "PRACTICAL") free.practicalOnly++;
    else free.any++;
  }
  return free;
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
  find(plan: PlanInput, type: LectureTypeValue, prev: Position | null, minDate: string, before?: Position | null, minMinutes?: number | null): Instance | null;
  /** Every feasible instance from `minDate` to `until` (inclusive), chronologically. Same rules as `find`; does not count skips. */
  scan(plan: PlanInput, type: LectureTypeValue, prev: Position | null, minDate: string, until: string, minMinutes?: number | null): Instance[];
  /** Why `find` came back empty. */
  diagnose(plan: PlanInput, type: LectureTypeValue, prev: Position | null, minDate: string, minMinutes?: number | null): { cause: UnscheduledCause; detail: string };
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

const MAX_SCAN = 200;

function makeFinder(calendar: CalendarInput, instancesOf: (sectionId: string) => Instance[], busy: BusyIndex, skipped: GenerationReport["skipped"]): Finder {
  const fitsLength = (inst: Instance, minMinutes?: number | null) => !minMinutes || inst.endMinutes - inst.startMinutes >= minMinutes;
  return {
    find(plan, type, prev, minDate, before, minMinutes) {
      const instances = instancesOf(plan.sectionId);
      const range = sectionRange(calendar, plan.sectionId);
      const earliest = prev && prev.date > minDate ? prev.date : minDate;
      const start = lowerBound(instances, earliest > range.startDate ? earliest : range.startDate);
      const roomId = roomFor(plan, type);
      for (let i = start; i < instances.length; i++) {
        const inst = instances[i];
        if (inst.date > range.endDate) return null;
        if (before && cmp(inst, before) >= 0) return null;
        if (!patternAccepts(inst.pattern, type) || !isAfter(inst, prev) || !fitsLength(inst, minMinutes)) continue;
        const clash = busy.clash({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId });
        if (clash) {
          skipped[clash === "FACULTY" ? "faculty" : clash === "SECTION" ? "section" : "room"]++;
          continue;
        }
        return inst;
      }
      return null;
    },
    scan(plan, type, prev, minDate, until, minMinutes) {
      const instances = instancesOf(plan.sectionId);
      const range = sectionRange(calendar, plan.sectionId);
      const earliest = prev && prev.date > minDate ? prev.date : minDate;
      const out: Instance[] = [];
      const roomId = roomFor(plan, type);
      for (let i = lowerBound(instances, earliest > range.startDate ? earliest : range.startDate); i < instances.length && out.length < MAX_SCAN; i++) {
        const inst = instances[i];
        if (inst.date > range.endDate || inst.date > until) break;
        if (!patternAccepts(inst.pattern, type) || !isAfter(inst, prev) || !fitsLength(inst, minMinutes)) continue;
        if (busy.clash({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId })) continue;
        out.push(inst);
      }
      return out;
    },
    diagnose(plan, type, prev, minDate, minMinutes) {
      const instances = instancesOf(plan.sectionId);
      const range = sectionRange(calendar, plan.sectionId);
      const inRange = instances.filter((i) => i.date >= range.startDate && i.date <= range.endDate);
      if (inRange.length === 0) return { cause: "NO_SLOTS", detail: "The section has no lecture slots within its semester dates." };
      const earliest = prev && prev.date > minDate ? prev.date : minDate;
      const later = inRange.filter((i) => i.date >= earliest && isAfter(i, prev));
      if (later.length === 0) return { cause: "SLOTS_EXHAUSTED", detail: "No lecture slot is left after the previous session within the section's semester dates." };
      const compatible = later.filter((i) => patternAccepts(i.pattern, type) && fitsLength(i, minMinutes));
      if (compatible.length === 0) {
        return { cause: "NO_COMPATIBLE_SLOT", detail: `${later.length} slot(s) remain, but none is a ${type === "THEORY" ? "theory" : "practical"} slot${minMinutes ? ` of at least ${minMinutes} minutes` : ""}.` };
      }
      const roomId = roomFor(plan, type);
      const counts = { FACULTY: 0, SECTION: 0, ROOM: 0 };
      for (const inst of compatible) {
        const clash = busy.clash({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId });
        if (clash) counts[clash]++;
      }
      const top = (Object.entries(counts) as ["FACULTY" | "SECTION" | "ROOM", number][]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      const cause = top === "FACULTY" ? "FACULTY_BUSY" : top === "SECTION" ? "SECTION_BUSY" : "ROOM_BUSY";
      const who = top === "FACULTY" ? "The faculty member is already booked or unavailable" : top === "SECTION" ? "The section is already booked" : "The room is already booked";
      return { cause, detail: `${compatible.length} compatible slot(s) remain, but every one is taken. ${who} in ${counts[top]} of them.` };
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

const unscheduledItem = (plan: PlanInput, s: PlanSessionInput, reason: UnscheduledReason, why?: { cause: UnscheduledCause; detail: string }): UnscheduledItem => ({
  plannedSessionId: s.id,
  planId: plan.planId,
  sequence: s.sequence,
  type: s.type,
  reason,
  message:
    reason === "SEQUENCE_BLOCKED"
      ? `${plan.subjectLabel} #${s.sequence}: an earlier session could not be placed, so the topic order cannot be kept`
      : `${plan.subjectLabel} #${s.sequence} (${s.type === "THEORY" ? "T" : "P"}): no free compatible slot left in the semester`,
  cause: reason === "SEQUENCE_BLOCKED" ? "SEQUENCE_BLOCKED" : why?.cause,
  detail: reason === "SEQUENCE_BLOCKED" ? "An earlier session of the same subject could not be placed, so the topic order cannot be kept." : why?.detail,
});

/** Deterministic plan order: biggest curricula first so scarce slots are claimed fairly, then stable ids. */
const planOrder = (a: PlanInput, b: PlanInput) => b.sessions.length - a.sessions.length || a.planId.localeCompare(b.planId);

// ---------------------------------------------------------------------------------------------
// Soft preferences
// ---------------------------------------------------------------------------------------------

const weightsOf = (soft: SoftConstraints): SoftWeights => ({ ...DEFAULT_SOFT_WEIGHTS, ...soft.weights });

/** Lecture slots of the calendar that sit completely between two lectures: the idle time a gap preference minimises. */
function idleSlotsBetween(calendar: CalendarInput, a: { endMinutes: number }, b: { startMinutes: number }): number {
  return calendar.slots.filter((slot) => slot.startMinutes >= a.endMinutes && slot.endMinutes <= b.startMinutes).length;
}

function idleTotal(calendar: CalendarInput, intervals: { startMinutes: number; endMinutes: number }[]): number {
  const sorted = [...intervals].sort((x, y) => x.startMinutes - y.startMinutes);
  let total = 0;
  for (let i = 1; i < sorted.length; i++) total += idleSlotsBetween(calendar, sorted[i - 1], sorted[i]);
  return total;
}

/**
 * What a pass has placed so far (plus the section's existing lectures), so a candidate slot can be costed. Pure bookkeeping:
 * it never decides what is feasible.
 */
class SoftState {
  private readonly sectionDay = new Map<string, { startMinutes: number; endMinutes: number }[]>();
  private readonly planDay = new Map<string, number>();
  private readonly sectionWeek = new Map<string, number>();

  constructor(private readonly calendar: CalendarInput, sections: Set<string>, existing: BusyInterval[]) {
    for (const b of existing) if (b.sectionId && sections.has(b.sectionId)) this.addSection(b.sectionId, b.date, b);
  }

  private addSection(sectionId: string, date: string, at: { startMinutes: number; endMinutes: number }) {
    const day = `${sectionId}|${date}`;
    this.sectionDay.set(day, [...(this.sectionDay.get(day) ?? []), { startMinutes: at.startMinutes, endMinutes: at.endMinutes }]);
    const week = `${sectionId}|${weekStart(date)}`;
    this.sectionWeek.set(week, (this.sectionWeek.get(week) ?? 0) + 1);
  }

  add(plan: PlanInput, inst: Instance) {
    this.addSection(plan.sectionId, inst.date, inst);
    const key = `${plan.planId}|${inst.date}`;
    this.planDay.set(key, (this.planDay.get(key) ?? 0) + 1);
  }

  cost(plan: PlanInput, inst: Instance, firstDate: string, soft: SoftConstraints): number {
    const w = weightsOf(soft);
    let cost = w.spread * diffDays(firstDate, inst.date);
    const sameDay = this.planDay.get(`${plan.planId}|${inst.date}`) ?? 0;
    if (soft.maxSameSubjectPerDay !== undefined && sameDay >= soft.maxSameSubjectPerDay) cost += w.sameSubjectDay * (sameDay + 1 - soft.maxSameSubjectPerDay);
    const day = this.sectionDay.get(`${plan.sectionId}|${inst.date}`) ?? [];
    if (day.length) cost += w.gap * (idleTotal(this.calendar, [...day, inst]) - idleTotal(this.calendar, day));
    cost += w.weeklyBalance * (this.sectionWeek.get(`${plan.sectionId}|${weekStart(inst.date)}`) ?? 0);
    return cost;
  }
}

/** The preferences a finished timetable does not meet, judged afresh from the placements and the section's existing lectures. */
function softViolations(input: GenerateInput, soft: SoftConstraints, placements: Placement[]): SoftViolation[] {
  const out: SoftViolation[] = [];
  const label = new Map(input.plans.map((p) => [p.planId, p.subjectLabel]));
  const max = soft.maxSameSubjectPerDay;
  if (max !== undefined) {
    const perDay = new Map<string, Placement[]>();
    for (const p of placements) perDay.set(`${p.planId}|${p.date}`, [...(perDay.get(`${p.planId}|${p.date}`) ?? []), p]);
    for (const list of perDay.values()) {
      if (list.length > max) out.push({ kind: "SAME_SUBJECT_PER_DAY", sectionId: list[0].sectionId, planId: list[0].planId, date: list[0].date, message: `${label.get(list[0].planId) ?? "Subject"}: ${list.length} lectures on ${list[0].date} (preferred at most ${max})` });
    }
  }
  const sections = new Set(placements.map((p) => p.sectionId));
  const existing = input.busy.filter((b) => b.sectionId && sections.has(b.sectionId));
  const days = new Map<string, { startMinutes: number; endMinutes: number; added: boolean }[]>();
  const weeks = new Map<string, number>();
  const note = (sectionId: string, date: string, at: { startMinutes: number; endMinutes: number }, added: boolean) => {
    days.set(`${sectionId}|${date}`, [...(days.get(`${sectionId}|${date}`) ?? []), { startMinutes: at.startMinutes, endMinutes: at.endMinutes, added }]);
    weeks.set(`${sectionId}|${weekStart(date)}`, (weeks.get(`${sectionId}|${weekStart(date)}`) ?? 0) + 1);
  };
  for (const b of existing) note(b.sectionId as string, b.date, b, false);
  for (const p of placements) note(p.sectionId, p.date, p, true);
  for (const [key, list] of days) {
    const [sectionId, date] = key.split("|");
    const sorted = [...list].sort((a, b) => a.startMinutes - b.startMinutes);
    for (let i = 1; i < sorted.length; i++) {
      const idle = idleSlotsBetween(input.calendar, sorted[i - 1], sorted[i]);
      if (idle > 0 && (sorted[i - 1].added || sorted[i].added)) out.push({ kind: "GAP", sectionId, date, message: `${date}: ${idle} idle lecture slot(s) between ${minutesToTime(sorted[i - 1].endMinutes)} and ${minutesToTime(sorted[i].startMinutes)}` });
    }
  }
  const bySection = new Map<string, { week: string; count: number }[]>();
  for (const [key, count] of weeks) {
    const [sectionId, week] = key.split("|");
    bySection.set(sectionId, [...(bySection.get(sectionId) ?? []), { week, count }]);
  }
  for (const [sectionId, list] of bySection) {
    const average = list.reduce((n, x) => n + x.count, 0) / list.length;
    for (const { week, count } of list) {
      if (count > Math.ceil(average) + 1) out.push({ kind: "WEEK_LOAD", sectionId, date: week, message: `Week of ${week}: ${count} lectures against an average of ${Math.round(average * 10) / 10}` });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.kind.localeCompare(b.kind) || (a.planId ?? "").localeCompare(b.planId ?? "") || a.message.localeCompare(b.message));
}

interface PassResult {
  placements: Placement[];
  unscheduled: UnscheduledItem[];
  skipped: GenerationReport["skipped"];
}

function runPass(input: GenerateInput, instancesOf: (sectionId: string) => Instance[], from: string, spread: boolean, soft?: SoftConstraints): PassResult {
  const busy = new BusyIndex(input.busy);
  const skipped = { faculty: 0, section: 0, room: 0 };
  const finder = makeFinder(input.calendar, instancesOf, busy, skipped);
  const state = soft ? new SoftState(input.calendar, new Set(input.plans.map((p) => p.sectionId)), input.busy) : null;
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
      const minMinutes = input.enforceDuration ? session.durationMinutes : null;
      // The first feasible slot, then (with preferences) the best-ranked feasible slot within the look-ahead window.
      const pick = (minDate: string): Instance | null => {
        const first = finder.find(plan, session.type, prev, minDate, null, minMinutes);
        if (!first || !soft || !state) return first;
        const candidates = finder.scan(plan, session.type, prev, first.date, addDays(first.date, soft.spreadWindowDays ?? 0), minMinutes);
        let best = first;
        let bestCost = state.cost(plan, first, first.date, soft);
        for (const candidate of candidates) {
          const cost = state.cost(plan, candidate, first.date, soft);
          // Strictly lower only: ties keep the earlier slot, so equal inputs always give equal timetables.
          if (cost < bestCost) {
            best = candidate;
            bestCost = cost;
          }
        }
        return best;
      };
      const target = spread ? addDays(planFrom, Math.floor((index * spanDays) / sessions.length)) : planFrom;
      let inst = pick(target);
      // The even spread is a preference; capacity always wins.
      if (!inst && spread) inst = pick(planFrom);
      if (!inst) {
        unscheduled.push(unscheduledItem(plan, session, "NO_CAPACITY", finder.diagnose(plan, session.type, prev, spread ? planFrom : target, minMinutes)));
        blocked = true;
        return;
      }
      const placement = toPlacement(plan, session, inst);
      busy.add({ ...inst, facultyId: plan.facultyId, sectionId: plan.sectionId, roomId: placement.roomId });
      state?.add(plan, inst);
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
  const weeklyBySection = new Map<string, Map<string, SlotPatternValue>>();
  const patternsOf = (sectionId: string | null | undefined) => {
    const key = sectionId && calendar.sectionWeekly?.[sectionId] ? sectionId : "";
    let map = weeklyBySection.get(key);
    if (!map) {
      map = new Map(weeklyFor(calendar, key || null).map((c) => [`${c.weekday}|${c.slotId}`, c.pattern]));
      weeklyBySection.set(key, map);
    }
    return map;
  };
  const index = new BusyIndex(busy);
  const sorted = [...placements].sort((a, b) => cmp(a, b) || a.plannedSessionId.localeCompare(b.plannedSessionId));
  for (const p of sorted) {
    const base = { date: p.date, startMinutes: p.startMinutes, plannedSessionId: p.plannedSessionId };
    const range = sectionRange(calendar, p.sectionId);
    if (p.date < range.startDate || p.date > range.endDate) {
      const own = p.sectionId && calendar.sectionWindows?.[p.sectionId];
      conflicts.push({ ...base, kind: "CALENDAR", message: own ? `${p.date} is outside this section's semester dates (${range.startDate} to ${range.endDate})` : `${p.date} is outside the semester dates` });
    } else if (!specialDay(calendar, p.date) && !calendar.workingDays.includes(weekdayOf(p.date))) {
      conflicts.push({ ...base, kind: "CALENDAR", message: `${p.date} is not a working day` });
    }
    const holiday = specialDay(calendar, p.date) ? undefined : isHoliday(calendar, p.date);
    if (holiday) conflicts.push({ ...base, kind: "HOLIDAY", message: `${p.date} falls on ${holiday.name}` });
    const pattern = patternsOf(p.sectionId).get(`${specialDay(calendar, p.date)?.followsWeekday ?? weekdayOf(p.date)}|${p.slotId}`);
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
  // Sections with their own weekly pattern get their own opportunities; every other section shares the default list.
  const own = new Map<string, Instance[]>();
  const instancesOf = (sectionId: string): Instance[] => {
    if (!input.calendar.sectionWeekly?.[sectionId]) return usable;
    let list = own.get(sectionId);
    if (!list) {
      list = enumerateInstances(input.calendar, sectionId).instances.filter((i) => i.date >= from);
      own.set(sectionId, list);
    }
    return list;
  };

  // Spread first; if that leaves sessions unplaced a compact layout may do better. Capacity is never traded for evenness.
  const attempt = (soft?: SoftConstraints) => {
    const spread = runPass(input, instancesOf, from, true, soft);
    const compact = spread.unscheduled.length > 0 ? runPass(input, instancesOf, from, false, soft) : spread;
    return compact.unscheduled.length < spread.unscheduled.length ? compact : spread;
  };
  let pass = attempt(input.soft);
  let relaxed = false;
  if (input.soft && pass.unscheduled.length > 0) {
    // Preferences must never cost a lecture: if the plain engine places more, its result wins.
    const plain = attempt();
    if (plain.unscheduled.length < pass.unscheduled.length) {
      pass = plain;
      relaxed = true;
    }
  }

  const placements = [...pass.placements].sort((a, b) => cmp(a, b) || a.plannedSessionId.localeCompare(b.plannedSessionId));
  const report = buildReport(input, usable, excludedHolidayDates, pass);
  if (input.soft) {
    report.soft = { applied: input.soft, violations: softViolations(input, input.soft, placements), relaxed };
    if (relaxed) report.warnings.push("Scheduling preferences were relaxed so that more lectures could be placed.");
  }
  return { placements, unscheduled: pass.unscheduled, report };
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
  const finder = makeFinder(input.calendar, () => instances, busy, skipped);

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
  const { instances } = enumerateInstances(input.calendar, input.plan.sectionId);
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
  const { instances } = enumerateInstances(calendar, booking.sectionId);
  const usable = instances.filter((i) => i.date >= fromDate);
  const skipped = { faculty: 0, section: 0, room: 0 };
  const finder = makeFinder(calendar, () => usable, new BusyIndex(busy), skipped);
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
