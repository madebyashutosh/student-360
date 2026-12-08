// Pure academic calculations. No database or framework imports: every rule here is unit-tested and
// driven by the grading scheme data it is given, never by constants.

export interface GradeBandInput {
  grade: string;
  minPercent: number;
  gradePoints: number;
  isPass: boolean;
}

export interface CgpaPolicy {
  attemptPolicy: "LATEST" | "BEST";
  /** Whether a subject whose counted attempt failed contributes to CGPA. */
  includesFailed: boolean;
  goodStandingMinCgpa: number;
}

/** A result with the subject and examination facts calculations need. */
export interface ResultFact {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  /** Semester the subject belongs to. */
  subjectSemester: number;
  examinationId: string;
  examinationName: string;
  /** Semester the examination was held for (>= subjectSemester; larger for backlog papers). */
  examSemester: number;
  academicYear: string;
  attemptNumber: number;
  marksObtained: number;
  maxMarks: number;
  grade: string;
  gradePoints: number;
  outcome: "PASS" | "FAIL";
}

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export function percentage(marks: number, max: number): number {
  return max > 0 ? (marks / max) * 100 : 0;
}

/** The band with the highest minimum that the percentage reaches; null when no band covers it. */
export function bandForPercent(bands: GradeBandInput[], percent: number): GradeBandInput | null {
  const sorted = [...bands].sort((a, b) => b.minPercent - a.minPercent);
  return sorted.find((b) => percent + 1e-9 >= b.minPercent) ?? null;
}

export function bandForGrade(bands: GradeBandInput[], grade: string): GradeBandInput | null {
  const wanted = grade.trim().toLowerCase();
  return bands.find((b) => b.grade.toLowerCase() === wanted) ?? null;
}

/** Problems that would make a scheme unusable: no bands, no zero band, or inconsistent points / outcomes. */
export function validateBands(bands: GradeBandInput[]): string[] {
  const problems: string[] = [];
  if (bands.length === 0) return ["A grading scheme needs at least one grade band"];
  const mins = bands.map((b) => b.minPercent);
  if (new Set(mins).size !== mins.length) problems.push("Two bands start at the same percentage");
  if (new Set(bands.map((b) => b.grade.toLowerCase())).size !== bands.length) problems.push("Grade names must be unique");
  if (!mins.includes(0)) problems.push("One band must start at 0% so every mark maps to a grade");
  if (bands.some((b) => b.minPercent < 0 || b.minPercent > 100)) problems.push("Band percentages must be between 0 and 100");
  // A higher percentage must never earn fewer grade points or turn a pass into a fail.
  const ascending = [...bands].sort((a, b) => a.minPercent - b.minPercent);
  for (let i = 1; i < ascending.length; i += 1) {
    const lower = ascending[i - 1];
    const upper = ascending[i];
    if (upper.gradePoints < lower.gradePoints) problems.push(`${upper.grade} earns fewer grade points than ${lower.grade}`);
    if (lower.isPass && !upper.isPass) problems.push(`${upper.grade} fails while the lower band ${lower.grade} passes`);
  }
  return problems;
}

/** SGPA = Σ(credits × grade points) / Σ credits. Null when there are no credits. */
export function weightedAverage(rows: { credits: number; gradePoints: number }[]): number | null {
  const credits = rows.reduce((sum, r) => sum + r.credits, 0);
  if (credits <= 0) return null;
  return round2(rows.reduce((sum, r) => sum + r.credits * r.gradePoints, 0) / credits);
}

export interface SemesterSummary {
  semester: number;
  academicYear: string | null;
  sgpa: number | null;
  credits: number;
  creditsEarned: number;
  subjects: number;
  /** Subjects of this semester currently failed (latest attempt failed). */
  backlogs: number;
}

const byAttempt = (a: ResultFact, b: ResultFact) => a.attemptNumber - b.attemptNumber;

function groupBySubject(rows: ResultFact[]): Map<string, ResultFact[]> {
  const map = new Map<string, ResultFact[]>();
  for (const row of rows) map.set(row.subjectId, [...(map.get(row.subjectId) ?? []), row]);
  for (const attempts of map.values()) attempts.sort(byAttempt);
  return map;
}

/** Subjects whose most recent attempt failed. */
export function activeBacklogSubjects(rows: ResultFact[]): string[] {
  return [...groupBySubject(rows).entries()]
    .filter(([, attempts]) => attempts[attempts.length - 1].outcome === "FAIL")
    .map(([subjectId]) => subjectId);
}

/** SGPA of a semester uses each of its subjects' first attempt, as originally sat. */
export function semesterSummaries(rows: ResultFact[]): SemesterSummary[] {
  const bySemester = new Map<number, ResultFact[]>();
  for (const row of rows) bySemester.set(row.subjectSemester, [...(bySemester.get(row.subjectSemester) ?? []), row]);
  const active = new Set(activeBacklogSubjects(rows));
  return [...bySemester.entries()]
    .sort(([a], [b]) => a - b)
    .map(([semester, all]) => {
      const firstAttempts = [...groupBySubject(all).values()].map((attempts) => attempts[0]);
      return {
        semester,
        academicYear: firstAttempts[0]?.academicYear ?? null,
        sgpa: weightedAverage(firstAttempts),
        credits: firstAttempts.reduce((s, r) => s + r.credits, 0),
        creditsEarned: firstAttempts.filter((r) => r.outcome === "PASS").reduce((s, r) => s + r.credits, 0),
        subjects: firstAttempts.length,
        backlogs: firstAttempts.filter((r) => active.has(r.subjectId)).length,
      };
    });
}

/** The attempt of each subject that counts towards CGPA under the policy. */
function countedAttempts(rows: ResultFact[], policy: CgpaPolicy): ResultFact[] {
  const counted: ResultFact[] = [];
  for (const attempts of groupBySubject(rows).values()) {
    const chosen =
      policy.attemptPolicy === "LATEST"
        ? attempts[attempts.length - 1]
        : attempts.reduce((best, a) => (a.gradePoints >= best.gradePoints ? a : best));
    if (chosen.outcome === "PASS" || policy.includesFailed) counted.push(chosen);
  }
  return counted;
}

/** Credit-weighted across every counted subject. Never an average of semester SGPAs. */
export function cgpa(rows: ResultFact[], policy: CgpaPolicy): number | null {
  return weightedAverage(countedAttempts(rows, policy));
}

export interface BacklogAttempt {
  attemptNumber: number;
  examinationName: string;
  academicYear: string;
  examSemester: number;
  marksObtained: number;
  maxMarks: number;
  grade: string;
  outcome: "PASS" | "FAIL";
}

export interface BacklogRecord {
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  credits: number;
  originalSemester: number;
  attempts: BacklogAttempt[];
  latest: BacklogAttempt;
  status: "ACTIVE" | "CLEARED";
  /** Examination semester / year of the first pass after a failure. */
  cleared: { semester: number; academicYear: string } | null;
}

/** Every subject the student ever failed, with its full attempt history. Failed attempts are never dropped. */
export function backlogRecords(rows: ResultFact[]): BacklogRecord[] {
  const records: BacklogRecord[] = [];
  for (const attempts of groupBySubject(rows).values()) {
    if (!attempts.some((a) => a.outcome === "FAIL")) continue;
    const history: BacklogAttempt[] = attempts.map((a) => ({
      attemptNumber: a.attemptNumber,
      examinationName: a.examinationName,
      academicYear: a.academicYear,
      examSemester: a.examSemester,
      marksObtained: a.marksObtained,
      maxMarks: a.maxMarks,
      grade: a.grade,
      outcome: a.outcome,
    }));
    const latest = history[history.length - 1];
    const firstFail = attempts.findIndex((a) => a.outcome === "FAIL");
    const clearing = attempts.slice(firstFail + 1).find((a) => a.outcome === "PASS");
    const first = attempts[0];
    records.push({
      subjectId: first.subjectId,
      subjectCode: first.subjectCode,
      subjectName: first.subjectName,
      credits: first.credits,
      originalSemester: first.subjectSemester,
      attempts: history,
      latest,
      status: latest.outcome === "FAIL" ? "ACTIVE" : "CLEARED",
      cleared: latest.outcome === "PASS" && clearing ? { semester: clearing.examSemester, academicYear: clearing.academicYear } : null,
    });
  }
  return records.sort((a, b) => a.originalSemester - b.originalSemester || a.subjectCode.localeCompare(b.subjectCode));
}

export interface ProgressionPoint {
  semester: number;
  sgpa: number | null;
  cgpa: number | null;
  activeBacklogs: number;
}

/** Position after each examination semester, using only results from examinations held up to then. */
export function progression(rows: ResultFact[], policy: CgpaPolicy): ProgressionPoint[] {
  const semesters = [...new Set(rows.map((r) => r.examSemester))].sort((a, b) => a - b);
  const sgpaBySemester = new Map(semesterSummaries(rows).map((s) => [s.semester, s.sgpa]));
  return semesters.map((semester) => {
    const upTo = rows.filter((r) => r.examSemester <= semester);
    return {
      semester,
      sgpa: sgpaBySemester.get(semester) ?? null,
      cgpa: cgpa(upTo, policy),
      activeBacklogs: activeBacklogSubjects(upTo).length,
    };
  });
}

export type Standing = "NO_RESULTS" | "GOOD" | "BACKLOGS" | "BELOW_THRESHOLD";

export const STANDING_LABELS: Record<Standing, string> = {
  NO_RESULTS: "No published results",
  GOOD: "Good standing",
  BACKLOGS: "Backlogs pending",
  BELOW_THRESHOLD: "Below required CGPA",
};

export function academicStanding(currentCgpa: number | null, activeBacklogs: number, policy: CgpaPolicy): Standing {
  if (currentCgpa === null && activeBacklogs === 0) return "NO_RESULTS";
  if (activeBacklogs > 0) return "BACKLOGS";
  if (currentCgpa !== null && currentCgpa < policy.goodStandingMinCgpa) return "BELOW_THRESHOLD";
  return "GOOD";
}

/** Next attempt number for a student's subject given the attempts already recorded. */
export const nextAttemptNumber = (existing: number[]) => (existing.length ? Math.max(...existing) + 1 : 1);
