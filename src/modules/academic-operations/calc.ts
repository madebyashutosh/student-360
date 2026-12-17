import { addDays, diffDays, weekStart, type LectureTypeValue } from "./engine";

export interface AlertConfigValues {
  /** Percentage points of the requirement completion may lag expected progress before "Attention required". */
  attentionBehindPercent: number;
  /** Lag at which a subject becomes "Critical". */
  criticalBehindPercent: number;
  /** Cancelled or not-conducted baseline lectures of one subject that make it "Critical". */
  criticalCancellations: number;
  /** Attendance within this many points above the threshold counts as approaching it. */
  attendanceMarginPercent: number;
}

/** Starting values used until an administrator or coordinator saves their own. */
export const DEFAULT_ALERT_CONFIG: AlertConfigValues = {
  attentionBehindPercent: 10,
  criticalBehindPercent: 25,
  criticalCancellations: 3,
  attendanceMarginPercent: 5,
};

export type LectureStatusValue = "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NOT_CONDUCTED";

/** What the progress figures need to know about one lecture row. */
export interface SessionFact {
  kind: "BASELINE" | "EXTRA";
  type: LectureTypeValue;
  status: LectureStatusValue;
  plannedSessionId: string | null;
  /** ISO date currently scheduled. */
  date: string;
  /** ISO date first scheduled. */
  originalDate: string;
  actualDate: string | null;
}

export interface PlannedFact {
  id: string;
  type: LectureTypeValue;
  /** Position in the plan; needed only to date a session that has no lecture yet. */
  sequence?: number;
}

/** The section's semester dates, used to date required sessions that have no lecture yet. */
export interface ExpectedWindow {
  start: string;
  end: string;
}

export interface TypeProgress {
  required: number;
  /** Required sessions that have a live (scheduled or completed) lecture. */
  scheduled: number;
  completed: number;
  /** Required minus completed. */
  pending: number;
  /** Baseline lecture records that were cancelled or not conducted. */
  cancelled: number;
  extraScheduled: number;
  extraCompleted: number;
  /** Required sessions whose first scheduled date is today or earlier. */
  expected: number;
  /** Required sessions with no live lecture. */
  unscheduled: number;
}

export interface ProgressSummary {
  theory: TypeProgress;
  practical: TypeProgress;
  total: TypeProgress;
  /** Scheduled lectures dated before today that nobody has marked yet. */
  overdueUnmarked: number;
  /** Every lecture record, required and extra, by how it ended or what is still ahead. Kept apart from the required counts. */
  records: { upcoming: number; cancelled: number; notConducted: number };
}

const blank = (): TypeProgress => ({
  required: 0,
  scheduled: 0,
  completed: 0,
  pending: 0,
  cancelled: 0,
  extraScheduled: 0,
  extraCompleted: 0,
  expected: 0,
  unscheduled: 0,
});

const isLive = (s: LectureStatusValue) => s === "SCHEDULED" || s === "COMPLETED";

/**
 * Derives required / scheduled / completed / pending / cancelled / extra figures from persisted rows.
 * Extra classes are counted only in the extra columns; they never reduce `pending`.
 *
 * Schedule pace compares `completed` with `expected`: the required sessions that were due by today. A session with a
 * lecture is due on the date it was first scheduled (`originalDate`). One with no lecture at all is due on the date the
 * even spread of the plan over the section's semester gives it (the same target the generator aims for), so leaving
 * sessions unscheduled cannot hide a backlog. Without a `window` such sessions are not dated and not expected.
 */
export function summarizeProgress(planned: PlannedFact[], sessions: SessionFact[], today: string, window?: ExpectedWindow): ProgressSummary {
  const out = { THEORY: blank(), PRACTICAL: blank() };
  const byPlanned = new Map<string, SessionFact[]>();
  for (const s of sessions) {
    if (s.kind === "BASELINE" && s.plannedSessionId) byPlanned.set(s.plannedSessionId, [...(byPlanned.get(s.plannedSessionId) ?? []), s]);
  }

  const order = [...planned].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0));
  const spanDays = window ? Math.max(diffDays(window.start, window.end), 1) : 0;
  const dueDate = (id: string): string | null => {
    if (!window) return null;
    const index = order.findIndex((o) => o.id === id);
    return addDays(window.start, Math.floor((index * spanDays) / order.length));
  };

  for (const p of planned) {
    const t = out[p.type];
    const rows = byPlanned.get(p.id) ?? [];
    t.required++;
    if (rows.some((r) => isLive(r.status))) t.scheduled++;
    else t.unscheduled++;
    if (rows.some((r) => r.status === "COMPLETED")) t.completed++;
    const due = rows.length > 0 ? rows.map((r) => r.originalDate).sort()[0] : dueDate(p.id);
    if (due !== null && due <= today) t.expected++;
    t.cancelled += rows.filter((r) => r.status === "CANCELLED" || r.status === "NOT_CONDUCTED").length;
  }
  for (const s of sessions) {
    if (s.kind !== "EXTRA") continue;
    if (s.status === "COMPLETED") out[s.type].extraCompleted++;
    if (isLive(s.status)) out[s.type].extraScheduled++;
  }
  for (const t of [out.THEORY, out.PRACTICAL]) t.pending = t.required - t.completed;

  const total = blank();
  for (const key of Object.keys(total) as (keyof TypeProgress)[]) total[key] = out.THEORY[key] + out.PRACTICAL[key];
  const overdueUnmarked = sessions.filter((s) => s.status === "SCHEDULED" && s.date < today).length;
  const records = {
    upcoming: sessions.filter((s) => s.status === "SCHEDULED" && s.date >= today).length,
    cancelled: sessions.filter((s) => s.status === "CANCELLED").length,
    notConducted: sessions.filter((s) => s.status === "NOT_CONDUCTED").length,
  };
  return { theory: out.THEORY, practical: out.PRACTICAL, total, overdueUnmarked, records };
}

export const percent = (part: number, whole: number): number | null => (whole === 0 ? null : Math.round((part / whole) * 1000) / 10);

export type HealthStatus = "ON_TRACK" | "ATTENTION" | "CRITICAL" | "NOT_SCHEDULED" | "NOT_PLANNED";

export const HEALTH_LABELS: Record<HealthStatus, string> = {
  ON_TRACK: "On track",
  ATTENTION: "Attention required",
  CRITICAL: "Critical",
  NOT_SCHEDULED: "Not yet scheduled",
  NOT_PLANNED: "No lecture plan",
};

export interface HealthInput {
  required: number;
  completed: number;
  expected: number;
  /** Baseline lecture records cancelled or not conducted. */
  cancelled: number;
  /** Required sessions with no live lecture yet. */
  unscheduled: number;
  /** Required sessions with no live lecture that cannot fit in the remaining free slots; 0 when unknown. */
  capacityShortfall: number;
}

export interface Health {
  status: HealthStatus;
  /** Percentage points completion trails expected progress. */
  behindPercent: number;
  reasons: string[];
}

/** Compares completion with where the schedule says it should be. A statement about pace, not a prediction. */
export function classifyHealth(input: HealthInput, config: AlertConfigValues): Health {
  const { required, completed, expected, cancelled, unscheduled, capacityShortfall } = input;
  if (required === 0) return { status: "NOT_PLANNED", behindPercent: 0, reasons: ["No sessions are planned yet"] };
  if (unscheduled === required && completed === 0) {
    return { status: "NOT_SCHEDULED", behindPercent: 0, reasons: ["No lecture has been scheduled yet"] };
  }
  const behind = Math.max(0, expected - completed);
  const behindPercent = Math.round((behind / required) * 1000) / 10;
  const critical: string[] = [];
  const attention: string[] = [];

  if (behindPercent >= config.criticalBehindPercent) critical.push(`Completion is ${behindPercent} points behind the schedule`);
  else if (behindPercent >= config.attentionBehindPercent) attention.push(`Completion is ${behindPercent} points behind the schedule`);
  if (capacityShortfall > 0) critical.push(`${capacityShortfall} required lecture(s) may not fit in the remaining free slots`);
  if (cancelled >= config.criticalCancellations) critical.push(`${cancelled} lectures cancelled or not conducted`);
  if (unscheduled > 0 && capacityShortfall === 0) attention.push(`${unscheduled} required lecture(s) not yet scheduled`);

  if (critical.length) return { status: "CRITICAL", behindPercent, reasons: [...critical, ...attention] };
  if (attention.length) return { status: "ATTENTION", behindPercent, reasons: attention };
  return { status: "ON_TRACK", behindPercent, reasons: [] };
}

export interface FreeCapacity {
  theoryOnly: number;
  practicalOnly: number;
  any: number;
}

/** How many unscheduled sessions cannot be accommodated by the free slots, respecting T / P / any patterns. */
export function capacityShortfall(needTheory: number, needPractical: number, free: FreeCapacity): number {
  const theoryOverflow = Math.max(0, needTheory - free.theoryOnly);
  const practicalOverflow = Math.max(0, needPractical - free.practicalOnly);
  return Math.max(0, theoryOverflow + practicalOverflow - free.any);
}

export interface SectionPlanNeed {
  planId: string;
  facultyId: string;
  theory: number;
  practical: number;
}

/**
 * How many unscheduled sessions of one section cannot fit, judged for the section as a whole instead of plan by plan:
 * every plan competes for the same free slots, and a faculty member teaching several of the section's subjects can only
 * be in the slots free for them. The result is the larger of the two shortfalls, shared out over the plans that need
 * slots (largest need first, then by id) so the figures add up to it. It is still an estimate: other sections' future
 * bookings are not known. The dry run in the readiness service is the exact figure.
 */
export function sectionShortfall(
  plans: SectionPlanNeed[],
  sectionFree: FreeCapacity,
  facultyFree: (facultyId: string) => FreeCapacity,
): { total: number; byPlan: Map<string, number> } {
  const sum = (list: SectionPlanNeed[]) => ({ theory: list.reduce((n, p) => n + p.theory, 0), practical: list.reduce((n, p) => n + p.practical, 0) });
  const all = sum(plans);
  let total = capacityShortfall(all.theory, all.practical, sectionFree);
  for (const facultyId of new Set(plans.map((p) => p.facultyId))) {
    const need = sum(plans.filter((p) => p.facultyId === facultyId));
    total = Math.max(total, capacityShortfall(need.theory, need.practical, facultyFree(facultyId)));
  }
  const byPlan = new Map<string, number>();
  let left = total;
  for (const plan of [...plans].sort((a, b) => b.theory + b.practical - (a.theory + a.practical) || a.planId.localeCompare(b.planId))) {
    const share = Math.min(left, plan.theory + plan.practical);
    byPlan.set(plan.planId, share);
    left -= share;
  }
  return { total, byPlan };
}

export interface WeekPoint {
  weekStart: string;
  planned: number;
  completed: number;
  cancelled: number;
  rescheduled: number;
  extra: number;
}

/**
 * Week-by-week figures for the progress charts. Planned counts required sessions by their first scheduled
 * week; completed by the week they were conducted; extras are counted apart.
 */
export function weeklySeries(
  sessions: SessionFact[],
  rescheduledOn: string[],
  range: { start: string; end: string },
): WeekPoint[] {
  const points = new Map<string, WeekPoint>();
  const at = (date: string) => {
    const key = weekStart(date);
    const existing = points.get(key);
    if (existing) return existing;
    const point: WeekPoint = { weekStart: key, planned: 0, completed: 0, cancelled: 0, rescheduled: 0, extra: 0 };
    points.set(key, point);
    return point;
  };
  for (let d = weekStart(range.start); d <= range.end; d = addDays(d, 7)) at(d);

  const firstSeen = new Map<string, string>();
  for (const s of sessions) {
    if (s.kind === "BASELINE" && s.plannedSessionId) {
      const known = firstSeen.get(s.plannedSessionId);
      if (!known || s.originalDate < known) firstSeen.set(s.plannedSessionId, s.originalDate);
    }
    if (s.status === "COMPLETED") {
      if (s.kind === "EXTRA") at(s.actualDate ?? s.date).extra++;
      else at(s.actualDate ?? s.date).completed++;
    }
    if (s.status === "CANCELLED" || s.status === "NOT_CONDUCTED") at(s.date).cancelled++;
  }
  for (const date of firstSeen.values()) at(date).planned++;
  for (const date of rescheduledOn) at(date).rescheduled++;
  return [...points.values()].sort((a, b) => a.weekStart.localeCompare(b.weekStart));
}

/** Adds up the progress of several plans (the subjects of one section, or every section in a report). */
export function mergeProgress(list: ProgressSummary[]): ProgressSummary {
  const sum = (pick: (p: ProgressSummary) => TypeProgress): TypeProgress => {
    const out = blank();
    for (const p of list) for (const key of Object.keys(out) as (keyof TypeProgress)[]) out[key] += pick(p)[key];
    return out;
  };
  return {
    theory: sum((p) => p.theory),
    practical: sum((p) => p.practical),
    total: sum((p) => p.total),
    overdueUnmarked: list.reduce((n, p) => n + p.overdueUnmarked, 0),
    records: {
      upcoming: list.reduce((n, p) => n + p.records.upcoming, 0),
      cancelled: list.reduce((n, p) => n + p.records.cancelled, 0),
      notConducted: list.reduce((n, p) => n + p.records.notConducted, 0),
    },
  };
}
