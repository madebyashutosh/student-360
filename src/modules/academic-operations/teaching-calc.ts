/**
 * Pure teaching-progress arithmetic and view types (no I/O, safe in client components).
 *
 * The progress unit is the subtopic. Three different questions, three different numbers:
 * - Syllabus coverage: how much of the syllabus (completed subtopics / total subtopics) has been taught, in any order.
 * - Schedule completion: how many of the scheduled lectures were actually held.
 * - Syllabus pace: actual coverage compared with the coverage the plan expected by today. It counts subtopics, not
 *   lectures; the lecture-based measure is Schedule pace (calc.ts). The two formulas are never combined.
 *
 * Topic and module progress is always derived from their subtopics; it is never recorded.
 */

export type SubtopicType = "THEORY" | "PRACTICAL";

export interface SubtopicFact {
  id: string;
  topicId: string;
  /** Position in the plan (module, topic, subtopic order). */
  sequence: number;
  type: SubtopicType;
  /** Planned lecture number (the planned session's position), or null when the subtopic is unassigned. */
  plannedLecture: number | null;
  /** Date of the planned lecture (its original date, so rescheduling does not change the expectation). */
  plannedDate: string | null;
  /** A non-voided final record exists. */
  done: boolean;
  doneDate: string | null;
  /** Non-voided sessions that advanced the subtopic without finishing it. */
  partialSessions: number;
  expectedSessions: number;
  /** Taught in a lecture other than the one it was planned for. */
  differentLecture: boolean;
}

export interface TopicFact {
  id: string;
  sequence: number;
  name: string;
  type: SubtopicType;
  moduleTitle: string | null;
  archived: boolean;
}

export interface LectureFact {
  status: "SCHEDULED" | "COMPLETED" | "CANCELLED" | "NOT_CONDUCTED";
  kind: "BASELINE" | "EXTRA";
}

export const pct = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part / whole) * 1000) / 10 : null);

/**
 * Credit of one subtopic: 1 once completed. A multi-session subtopic earns partial credit for each recorded session,
 * never reaching 1 until its final record exists, so it counts as `sessions / expectedSessions` (at most
 * `(expected - 1) / expected`). Subtopics that need a single session are therefore simply done or not done.
 */
export function subtopicCredit(s: Pick<SubtopicFact, "done" | "partialSessions" | "expectedSessions">): number {
  if (s.done) return 1;
  if (s.expectedSessions <= 1) return 0;
  return Math.min(s.partialSessions, s.expectedSessions - 1) / s.expectedSessions;
}

export interface Coverage {
  total: number;
  completed: number;
  pending: number;
  /** Subtopic-equivalents earned; equals `completed` unless multi-session subtopics have partial progress. */
  weighted: number;
  /** True when partial progress is part of the percentage. */
  usesPartial: boolean;
  percent: number | null;
}

/** Completed subtopics / total subtopics, with partial credit only for subtopics that have recorded partial sessions. */
export function syllabusCoverage(subtopics: SubtopicFact[]): Coverage {
  const completed = subtopics.filter((s) => s.done).length;
  const weighted = Math.round(subtopics.reduce((n, s) => n + subtopicCredit(s), 0) * 1000) / 1000;
  return { total: subtopics.length, completed, pending: subtopics.length - completed, weighted, usesPartial: weighted !== completed, percent: pct(weighted, subtopics.length) };
}

/** Held baseline lectures / scheduled baseline lectures. Cancelled lectures leave the denominator; not-conducted ones stay in it. */
export function scheduleCompletion(lectures: LectureFact[]): { scheduled: number; completed: number; notConducted: number; cancelled: number; percent: number | null } {
  const baseline = lectures.filter((l) => l.kind === "BASELINE");
  const count = (s: LectureFact["status"]) => baseline.filter((l) => l.status === s).length;
  const scheduled = baseline.length - count("CANCELLED");
  return { scheduled, completed: count("COMPLETED"), notConducted: count("NOT_CONDUCTED"), cancelled: count("CANCELLED"), percent: pct(count("COMPLETED"), scheduled) };
}

export interface Pace {
  /** Subtopics whose planned lecture date has come. */
  expectedSubtopics: number;
  expectedPercent: number | null;
  actualPercent: number | null;
  gap: number | null;
  status: "AHEAD" | "ON_TRACK" | "BEHIND" | "UNKNOWN";
}

/**
 * Actual coverage minus the coverage the plan expected by `today` (the subtopics whose planned lecture date has come).
 * Negative means behind. Counts syllabus, not the number of lectures held. Null until a planned lecture has a date.
 */
export function teachingPace(subtopics: SubtopicFact[], today: string): Pace {
  const dated = subtopics.filter((s) => s.plannedDate);
  const expectedSubtopics = dated.filter((s) => (s.plannedDate ?? "") <= today).length;
  const expectedPercent = dated.length ? pct(expectedSubtopics, subtopics.length) : null;
  const actualPercent = syllabusCoverage(subtopics).percent;
  if (expectedPercent === null || actualPercent === null) return { expectedSubtopics, expectedPercent, actualPercent, gap: null, status: "UNKNOWN" };
  const gap = Math.round((actualPercent - expectedPercent) * 10) / 10;
  return { expectedSubtopics, expectedPercent, actualPercent, gap, status: gap > 0 ? "AHEAD" : gap === 0 ? "ON_TRACK" : "BEHIND" };
}

/** Completed subtopics while an earlier-planned subtopic is still pending (plan order: lecture number, then sequence). */
export function outOfOrderSubtopics(subtopics: SubtopicFact[]): string[] {
  const ordered = [...subtopics].sort((a, b) => (a.plannedLecture ?? Infinity) - (b.plannedLecture ?? Infinity) || a.sequence - b.sequence);
  const result: string[] = [];
  let earlierPending = false;
  for (const s of ordered) {
    if (s.done && earlierPending) result.push(s.id);
    if (!s.done) earlierPending = true;
  }
  return result;
}

export interface TopicProgress {
  topicId: string;
  name: string;
  moduleTitle: string | null;
  type: SubtopicType;
  total: number;
  completed: number;
  percent: number | null;
  /** Derived: every subtopic is completed. */
  complete: boolean;
  archived: boolean;
}

export interface ModuleProgress {
  title: string | null;
  topics: number;
  completedTopics: number;
  total: number;
  completed: number;
  percent: number | null;
  /** Derived: every topic of the module is complete. */
  complete: boolean;
}

export function topicProgress(topics: TopicFact[], subtopics: SubtopicFact[]): TopicProgress[] {
  return [...topics]
    .sort((a, b) => a.sequence - b.sequence)
    .map((t) => {
      const own = subtopics.filter((s) => s.topicId === t.id);
      const cov = syllabusCoverage(own);
      return { topicId: t.id, name: t.name, moduleTitle: t.moduleTitle, type: t.type, total: own.length, completed: cov.completed, percent: cov.percent, complete: own.length > 0 && cov.completed === own.length, archived: t.archived };
    });
}

export function moduleProgress(topics: TopicProgress[]): ModuleProgress[] {
  const groups = new Map<string, ModuleProgress>();
  for (const t of topics.filter((x) => !x.archived && x.total > 0)) {
    const key = t.moduleTitle ?? "";
    const g = groups.get(key) ?? { title: t.moduleTitle, topics: 0, completedTopics: 0, total: 0, completed: 0, percent: null, complete: false };
    g.topics++;
    g.completedTopics += t.complete ? 1 : 0;
    g.total += t.total;
    g.completed += t.completed;
    groups.set(key, g);
  }
  return [...groups.values()].map((g) => ({ ...g, percent: pct(g.completed, g.total), complete: g.topics > 0 && g.completedTopics === g.topics }));
}

export function typeProgress(subtopics: SubtopicFact[]): Record<SubtopicType, { total: number; completed: number; percent: number | null }> {
  const one = (type: SubtopicType) => {
    const own = subtopics.filter((s) => s.type === type);
    const cov = syllabusCoverage(own);
    return { total: own.length, completed: cov.completed, percent: cov.percent };
  };
  return { THEORY: one("THEORY"), PRACTICAL: one("PRACTICAL") };
}

/** A subject is at risk when it is behind the plan by at least `behindPoints` or has no syllabus progress while classes are overdue. */
export function atRisk(pace: Pace, coveragePercent: number | null, behindPoints = 10): string[] {
  const reasons: string[] = [];
  if (pace.gap !== null && pace.gap <= -behindPoints) reasons.push(`${Math.abs(pace.gap)} percentage points behind the planned pace`);
  if (pace.expectedSubtopics > 0 && (coveragePercent ?? 0) === 0) reasons.push("No subtopic recorded although lectures were planned");
  return reasons;
}

// View types -------------------------------------------------------------------------------------------

export interface SectionSubtopicView {
  id: string;
  sequence: number;
  name: string;
  description: string | null;
  type: SubtopicType;
  /** Stable identity of the planned lecture; the number below is only its current position. */
  plannedLectureId: string | null;
  plannedLecture: number | null;
  plannedDate: string | null;
  estimatedMinutes: number | null;
  reference: string | null;
  expectedSessions: number;
  archived: boolean;
  done: boolean;
  doneDate: string | null;
  doneBy: string | null;
  /** The non-voided final record, for correction. */
  recordId: string | null;
  partialSessions: number;
  /** The lecture the subtopic was actually taught in (its date), when it differs from the planned one. */
  taughtInLectureDate: string | null;
  differentLecture: boolean;
}

export interface SectionTopicView {
  id: string;
  sequence: number;
  moduleTitle: string | null;
  name: string;
  description: string | null;
  type: SubtopicType;
  learningOutcomes: string | null;
  resources: string | null;
  archived: boolean;
  sourceTopicId: string | null;
  subtopics: SectionSubtopicView[];
}

/** One planned lecture of the section with the subtopics planned for it. */
export interface SectionLectureView {
  id: string;
  number: number;
  type: SubtopicType;
  label: string;
  plannedDate: string | null;
  subtopicIds: string[];
}

export interface SectionTeachingView {
  planId: string;
  versionId: string | null;
  sourceVersion: number | null;
  /** False for plans made from a flat list of sessions; they keep using the existing session editor. */
  structured: boolean;
  topics: SectionTopicView[];
  lectures: SectionLectureView[];
  totals: { modules: number; topics: number; subtopics: number; lectures: number; completed: number };
  reconciliation: { ok: boolean; messages: string[]; plan: { theory: number; practical: number }; demand: { theory: number; practical: number } };
}

export interface LectureSubtopicOption {
  lectureType: SubtopicType;
  /** Subtopics planned for this lecture slot; preselected in the completion dialog but never recorded automatically. */
  plannedSubtopicIds: string[];
  /** Number of the lecture planned for this slot. */
  plannedLecture: number | null;
  topics: {
    id: string;
    name: string;
    moduleTitle: string | null;
    subtopics: { id: string; name: string; plannedLecture: number | null; done: boolean; partialSessions: number; expectedSessions: number }[];
  }[];
}

export interface TeachingDashboardRow {
  planId: string;
  subjectId: string;
  subjectCode: string;
  subjectName: string;
  departmentId: string;
  sectionId: string;
  sectionName: string;
  programLabel: string;
  academicYear: string;
  semester: number;
  facultyId: string;
  facultyName: string;
  counts: { modules: number; topics: number; subtopics: number };
  coverage: Coverage;
  schedule: ReturnType<typeof scheduleCompletion>;
  pace: Pace;
  completedTopics: number;
  completedModules: number;
  outOfOrder: number;
  differentLecture: number;
  types: ReturnType<typeof typeProgress>;
  modules: ModuleProgress[];
  topics: TopicProgress[];
  atRisk: string[];
  facultyActivity: { facultyId: string; facultyName: string; subtopics: number; lastDate: string | null }[];
}
