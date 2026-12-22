import { attendancePercent } from "./calc";
import { ATTENDED_STATUSES, type AttendanceStatusValue } from "./shared";

/**
 * Pure arithmetic for the attendance analytics (no I/O, safe in client components). Input is only SUBMITTED sessions
 * of classes that were held, so a missing submission can never be mistaken for absence: it simply has no facts here.
 */

export interface SessionFact {
  id: string;
  /** YYYY-MM-DD */
  date: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  sectionId: string;
  sectionName: string;
  programId: string;
  programName: string;
  departmentId: string;
  batch: number;
  records: { studentId: string; status: AttendanceStatusValue }[];
}

export interface Pct {
  attended: number;
  marked: number;
  percent: number | null;
}

const pctOf = (attended: number, marked: number): Pct => ({ attended, marked, percent: attendancePercent(attended, marked) });
const isAttended = (s: AttendanceStatusValue) => ATTENDED_STATUSES.includes(s);

function tally(facts: SessionFact[]): Pct {
  let attended = 0;
  let marked = 0;
  for (const f of facts) for (const r of f.records) {
    marked++;
    if (isAttended(r.status)) attended++;
  }
  return pctOf(attended, marked);
}

export interface TrendPoint extends Pct {
  /** Week start (Monday, YYYY-MM-DD) or month (YYYY-MM). */
  period: string;
  sessions: number;
}

/** Monday of the week containing the ISO date. */
export function weekStart(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

export function trend(facts: SessionFact[], by: "week" | "month"): TrendPoint[] {
  const groups = new Map<string, SessionFact[]>();
  for (const f of facts) {
    const key = by === "week" ? weekStart(f.date) : f.date.slice(0, 7);
    groups.set(key, [...(groups.get(key) ?? []), f]);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, fs]) => ({ period, sessions: fs.length, ...tally(fs) }));
}

export const DISTRIBUTION_BUCKETS = [
  { label: "Below 50%", min: 0, max: 50 },
  { label: "50–59%", min: 50, max: 60 },
  { label: "60–69%", min: 60, max: 70 },
  { label: "70–79%", min: 70, max: 80 },
  { label: "80–89%", min: 80, max: 90 },
  { label: "90–100%", min: 90, max: 101 },
] as const;

export function distribution(percents: number[]): { label: string; count: number }[] {
  return DISTRIBUTION_BUCKETS.map((b) => ({ label: b.label, count: percents.filter((p) => p >= b.min && p < b.max).length }));
}

export interface StudentStat extends Pct {
  studentId: string;
  /** Records per status, so the status filter and the table can show why a student is listed. */
  byStatus: Record<AttendanceStatusValue, number>;
  /** Context of the student's first session, used to resolve the institutional threshold. */
  programId: string;
  departmentId: string;
  batch: number;
  sectionName: string;
  threshold: number | null;
  below: boolean;
}

export function studentStats(facts: SessionFact[], resolve: (ctx: { programId: string; departmentId: string; batch: number }) => number | null, override: number | null): StudentStat[] {
  const by = new Map<string, StudentStat>();
  for (const f of facts) {
    for (const r of f.records) {
      const s = by.get(r.studentId) ?? { studentId: r.studentId, attended: 0, marked: 0, percent: null, byStatus: { PRESENT: 0, LATE: 0, ABSENT: 0, EXCUSED: 0 }, programId: f.programId, departmentId: f.departmentId, batch: f.batch, sectionName: f.sectionName, threshold: null, below: false };
      s.marked++;
      s.byStatus[r.status]++;
      if (isAttended(r.status)) s.attended++;
      by.set(r.studentId, s);
    }
  }
  return [...by.values()].map((s) => {
    const threshold = override ?? resolve(s);
    const percent = attendancePercent(s.attended, s.marked);
    return { ...s, percent, threshold, below: threshold !== null && percent !== null && percent < threshold };
  });
}

export interface GroupRow extends Pct {
  key: string;
  label: string;
  sessions: number;
  students: number;
  below: number;
}

/** One row per group key (section, subject, batch) with students counted once per group. */
export function groupBy(facts: SessionFact[], keyOf: (f: SessionFact) => { key: string; label: string }, students: Map<string, StudentStat>): GroupRow[] {
  const groups = new Map<string, { label: string; facts: SessionFact[] }>();
  for (const f of facts) {
    const k = keyOf(f);
    const g = groups.get(k.key) ?? { label: k.label, facts: [] };
    g.facts.push(f);
    groups.set(k.key, g);
  }
  return [...groups.entries()]
    .map(([key, g]) => {
      const ids = new Set(g.facts.flatMap((f) => f.records.map((r) => r.studentId)));
      return { key, label: g.label, sessions: g.facts.length, students: ids.size, below: [...ids].filter((id) => students.get(id)?.below).length, ...tally(g.facts) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

export interface SessionRow extends Pct {
  id: string;
  date: string;
  subjectCode: string;
  subjectName: string;
  sectionName: string;
  absent: number;
}

export function sessionRows(facts: SessionFact[]): SessionRow[] {
  return [...facts]
    .sort((a, b) => b.date.localeCompare(a.date) || a.subjectCode.localeCompare(b.subjectCode))
    .map((f) => ({ id: f.id, date: f.date, subjectCode: f.subjectCode, subjectName: f.subjectName, sectionName: f.sectionName, absent: f.records.filter((r) => !isAttended(r.status)).length, ...tally([f]) }));
}

export const overall = tally;
