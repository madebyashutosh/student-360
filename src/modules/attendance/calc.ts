import { ATTENDED_STATUSES, type AttendanceStatusValue, type EligibilityStatus, type ThresholdLevel } from "./shared";

export const isAttended = (status: AttendanceStatusValue): boolean => ATTENDED_STATUSES.includes(status);

/**
 * Attendance percentage with two decimals, rounded half up using integer arithmetic.
 * Returns null when no sessions were conducted: there is nothing to measure.
 */
export function attendancePercent(attended: number, conducted: number): number | null {
  if (conducted <= 0) return null;
  return Math.floor((attended * 10000 * 2 + conducted) / (conducted * 2)) / 100;
}

export interface Evaluation {
  status: EligibilityStatus;
  reason: "NO_SESSIONS" | "NO_THRESHOLD" | null;
}

/**
 * Eligibility from raw counts. The comparison is exact (not on the rounded percentage), so a student
 * exactly at the threshold is eligible. Zero conducted sessions or no threshold is "not evaluated".
 */
export function evaluateEligibility(attended: number, conducted: number, thresholdPercent: number | null): Evaluation {
  if (conducted <= 0) return { status: "NOT_EVALUATED", reason: "NO_SESSIONS" };
  if (thresholdPercent === null) return { status: "NOT_EVALUATED", reason: "NO_THRESHOLD" };
  const thresholdHundredths = Math.round(thresholdPercent * 100);
  return attended * 10000 >= thresholdHundredths * conducted
    ? { status: "ELIGIBLE", reason: null }
    : { status: "BELOW_THRESHOLD", reason: null };
}

export interface ThresholdCandidate {
  level: ThresholdLevel;
  departmentId: string | null;
  programId: string | null;
  /** Narrows a program threshold to one admission year; null covers every year. */
  admissionYear: number | null;
  subjectId: string | null;
  minPercent: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

export interface ThresholdContext {
  departmentId?: string | null;
  programId?: string | null;
  admissionYear?: number | null;
  subjectId?: string | null;
}

const PRECEDENCE: ThresholdLevel[] = ["SUBJECT", "PROGRAM", "DEPARTMENT", "INSTITUTION"];

const matches = (t: ThresholdCandidate, ctx: ThresholdContext): boolean => {
  switch (t.level) {
    case "SUBJECT":
      return !!ctx.subjectId && t.subjectId === ctx.subjectId;
    case "PROGRAM":
      return !!ctx.programId && t.programId === ctx.programId && (t.admissionYear === null || t.admissionYear === ctx.admissionYear);
    case "DEPARTMENT":
      return !!ctx.departmentId && t.departmentId === ctx.departmentId;
    case "INSTITUTION":
      return true;
  }
};

/**
 * The threshold in force on `asOf`: the most specific matching scope wins
 * (subject, then program, then department, then institution).
 * Pass `levels` to exclude levels, e.g. semester totals ignore subject thresholds.
 */
export function resolveThreshold(
  rows: ThresholdCandidate[],
  ctx: ThresholdContext,
  asOf: Date = new Date(),
  levels: ThresholdLevel[] = PRECEDENCE,
): ThresholdCandidate | null {
  const active = rows.filter(
    (t) => levels.includes(t.level) && t.effectiveFrom <= asOf && (t.effectiveTo === null || t.effectiveTo > asOf) && matches(t, ctx),
  );
  for (const level of PRECEDENCE) {
    const at = active
      .filter((t) => t.level === level)
      .sort((a, b) => Number(b.admissionYear !== null) - Number(a.admissionYear !== null) || b.effectiveFrom.getTime() - a.effectiveFrom.getTime());
    if (at[0]) return at[0];
  }
  return null;
}

export interface Tally {
  attended: number;
  conducted: number;
}

export const addTally = (a: Tally, b: Tally): Tally => ({ attended: a.attended + b.attended, conducted: a.conducted + b.conducted });
