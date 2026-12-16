/**
 * Pure teaching plan logic shared by the server, the Excel import and the editor: the module → topic → subtopic
 * tree, the planned lectures derived from it, and validation. No I/O.
 *
 * A subtopic is the smallest trackable syllabus unit. Every subtopic is planned for one lecture number; a lecture
 * may hold many subtopics (from several topics) and a topic may span many lectures. The lectures derived from the
 * subtopics are the one source of lecture demand.
 */

export const LECTURE_TYPES = ["THEORY", "PRACTICAL"] as const;
export type TeachingLectureType = (typeof LECTURE_TYPES)[number];
export const LECTURE_TYPE_LABELS: Record<TeachingLectureType, string> = { THEORY: "Theory", PRACTICAL: "Practical" };

/** Upper bounds that keep one plan reviewable and the generated timetable bounded. */
export const MAX_LECTURES = 300;
export const MAX_SUBTOPICS = 1500;
export const MAX_EXPECTED_SESSIONS = 10;

export interface TeachingSubtopicDraft {
  /** Present when the subtopic already exists (editor round trips); never trusted for identity on save. */
  id?: string;
  name: string;
  description?: string;
  type: TeachingLectureType;
  /** Number of the planned lecture (1-based, contiguous across the plan). */
  plannedLecture: number;
  estimatedMinutes?: number;
  reference?: string;
  /** Lectures the subtopic is expected to need; 1 (default) means one completion finishes it. */
  expectedSessions?: number;
}

export interface TeachingTopicDraft {
  id?: string;
  name: string;
  description?: string;
  /** Default type of new subtopics; each subtopic carries its own authoritative type. */
  type: TeachingLectureType;
  learningOutcomes?: string;
  resources?: string;
  subtopics: TeachingSubtopicDraft[];
}

export interface TeachingModuleDraft {
  id?: string;
  title: string;
  description?: string;
  topics: TeachingTopicDraft[];
}

export interface TeachingPlanTree {
  modules: TeachingModuleDraft[];
}

export interface TeachingIssue {
  /** Spreadsheet row (1-based, header = 1) when the issue comes from an import. */
  row?: number;
  /** Where in the tree, e.g. "Module 1 › Topic › Subtopic". */
  path?: string;
  message: string;
}

export interface TeachingTotals {
  modules: number;
  topics: number;
  subtopics: number;
  /** Distinct planned lectures: the lecture demand. */
  lectures: number;
  theoryLectures: number;
  practicalLectures: number;
}

export interface FlatSubtopic {
  subtopic: TeachingSubtopicDraft;
  topic: TeachingTopicDraft;
  module: TeachingModuleDraft;
  moduleIndex: number;
  topicIndex: number;
  /** 1-based teaching order of the subtopic across the plan. */
  sequence: number;
}

export function flattenTree(tree: TeachingPlanTree): FlatSubtopic[] {
  const out: FlatSubtopic[] = [];
  tree.modules.forEach((module, moduleIndex) =>
    module.topics.forEach((topic, topicIndex) =>
      topic.subtopics.forEach((subtopic) => out.push({ subtopic, topic, module, moduleIndex, topicIndex, sequence: out.length + 1 })),
    ),
  );
  return out;
}

export interface LectureGroup {
  number: number;
  /** Null only for an invalid lecture that mixes types. */
  type: TeachingLectureType | null;
  subtopics: FlatSubtopic[];
}

/** The planned lectures implied by the subtopics, ordered by lecture number. */
export function lectureGroups(tree: TeachingPlanTree): LectureGroup[] {
  const map = new Map<number, FlatSubtopic[]>();
  for (const f of flattenTree(tree)) map.set(f.subtopic.plannedLecture, [...(map.get(f.subtopic.plannedLecture) ?? []), f]);
  return [...map.entries()]
    .sort(([a], [b]) => a - b)
    .map(([number, subtopics]) => {
      const types = new Set(subtopics.map((s) => s.subtopic.type));
      return { number, type: types.size === 1 ? subtopics[0].subtopic.type : null, subtopics };
    });
}

/** Label of one planned lecture as it appears on timetables: its topics and the subtopics planned for it. */
export function lectureLabel(parts: { topic: string; subtopic: string }[]): string {
  const byTopic = new Map<string, string[]>();
  for (const p of parts) byTopic.set(p.topic, [...(byTopic.get(p.topic) ?? []), p.subtopic]);
  const label = [...byTopic].map(([topic, subs]) => `${topic}: ${subs.join(", ")}`).join("; ");
  return label.length > 300 ? `${label.slice(0, 297)}...` : label || "Lecture";
}

export interface DemandCount {
  theory: number;
  practical: number;
}

/** Lecture demand implied by the plan: distinct planned lectures per type. */
export function deriveDemand(tree: TeachingPlanTree): DemandCount {
  const groups = lectureGroups(tree);
  return { theory: groups.filter((g) => g.type === "THEORY").length, practical: groups.filter((g) => g.type === "PRACTICAL").length };
}

export function treeTotals(tree: TeachingPlanTree): TeachingTotals {
  const demand = deriveDemand(tree);
  return {
    modules: tree.modules.length,
    topics: tree.modules.reduce((n, m) => n + m.topics.length, 0),
    subtopics: flattenTree(tree).length,
    lectures: lectureGroups(tree).length,
    theoryLectures: demand.theory,
    practicalLectures: demand.practical,
  };
}

const key = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Lecture numbers must run 1..N without gaps; returns the missing numbers. */
export function missingLectureNumbers(numbers: readonly number[]): number[] {
  const present = new Set(numbers);
  const max = Math.max(0, ...numbers);
  const missing: number[] = [];
  for (let n = 1; n <= max; n++) if (!present.has(n)) missing.push(n);
  return missing;
}

/**
 * Lecture numbers must run 1..N without gaps before a plan can be published or imported. A draft may have gaps while
 * it is being edited, so this is checked apart from `validateTree`.
 */
export function numberingIssues(tree: TeachingPlanTree): TeachingIssue[] {
  const missing = missingLectureNumbers(lectureGroups(tree).map((g) => g.number).filter((n) => Number.isInteger(n) && n >= 1));
  return missing.length ? [{ message: `Lecture numbers must run from 1 without gaps; missing ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? "…" : ""}` }] : [];
}

/** Everything that must be fixed before a plan can be published: numbering gaps, topics and modules without content. */
export function publishIssues(tree: TeachingPlanTree): TeachingIssue[] {
  const issues = numberingIssues(tree);
  if (flattenTree(tree).length === 0) issues.push({ message: "Add at least one subtopic" });
  for (const m of tree.modules) {
    if (m.topics.length === 0) issues.push({ path: m.title, message: `Module "${m.title}" has no topics` });
    for (const t of m.topics) if (t.subtopics.length === 0) issues.push({ path: `${m.title} › ${t.name}`, message: `Topic "${t.name}" has no subtopics` });
  }
  return issues;
}

/** Structural checks the schema cannot express: duplicates, one type per lecture and size limits. Blocks saving. */
export function validateTree(tree: TeachingPlanTree): TeachingIssue[] {
  const issues: TeachingIssue[] = [];
  const modules = new Set<string>();
  for (const m of tree.modules) {
    if (modules.has(key(m.title))) issues.push({ path: m.title, message: `Duplicate module "${m.title}"` });
    modules.add(key(m.title));
    const topics = new Set<string>();
    for (const t of m.topics) {
      const where = `${m.title} › ${t.name}`;
      if (topics.has(key(t.name))) issues.push({ path: where, message: `Duplicate topic "${t.name}" in ${m.title}` });
      topics.add(key(t.name));
      const subs = new Map<string, number>();
      for (const s of t.subtopics) {
        const earlier = subs.get(key(s.name));
        if (earlier !== undefined) {
          issues.push({ path: `${where} › ${s.name}`, message: earlier === s.plannedLecture ? `Subtopic "${s.name}" is listed twice in ${t.name}` : `Subtopic "${s.name}" is assigned to both lecture ${earlier} and lecture ${s.plannedLecture}; assign it once` });
        }
        subs.set(key(s.name), s.plannedLecture);
        if (!Number.isInteger(s.plannedLecture) || s.plannedLecture < 1) issues.push({ path: `${where} › ${s.name}`, message: "The planned lecture must be a whole number from 1" });
      }
    }
  }
  const groups = lectureGroups(tree);
  for (const g of groups) {
    if (g.type === null) issues.push({ message: `Lecture ${g.number} mixes Theory and Practical subtopics; a lecture has one type` });
  }
  if (groups.length > MAX_LECTURES) issues.push({ message: `A plan can hold at most ${MAX_LECTURES} lectures; this one has ${groups.length}` });
  const subtopics = flattenTree(tree).length;
  if (subtopics > MAX_SUBTOPICS) issues.push({ message: `A plan can hold at most ${MAX_SUBTOPICS} subtopics; this one has ${subtopics}` });
  return issues;
}

/** Percentage helper shared with the progress figures; one decimal place. */
export const pct = (part: number, whole: number): number => (whole <= 0 ? 0 : Math.round((part / whole) * 1000) / 10);

// Spreadsheet -----------------------------------------------------------------------------------------

export const TEMPLATE_HEADERS = ["Module", "Topic", "Subtopic", "Planned Lecture", "Lecture Type", "Description"] as const;
type Header = (typeof TEMPLATE_HEADERS)[number];
const REQUIRED_HEADERS: readonly Header[] = ["Module", "Topic", "Subtopic", "Planned Lecture", "Lecture Type"];

export const TEMPLATE_EXAMPLE_ROWS: readonly (readonly (string | number)[])[] = [
  ["Module 1", "Introduction to DBMS", "What is DBMS?", 1, "Theory", "DBMS fundamentals"],
  ["Module 1", "Introduction to DBMS", "File System vs DBMS", 1, "Theory", "Comparison"],
  ["Module 1", "Introduction to DBMS", "Advantages of DBMS", 2, "Theory", "DBMS benefits"],
  ["Module 1", "Database Architecture", "Three Schema Architecture", 2, "Theory", "Architecture"],
  ["Module 1", "Database Architecture", "Data Independence", 3, "Theory", "Data independence"],
];

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Maps the header row to column indexes; unknown columns are ignored, missing required ones are reported. */
function mapHeaders(headerRow: readonly string[]): { index: Partial<Record<Header, number>>; issues: TeachingIssue[] } {
  const index: Partial<Record<Header, number>> = {};
  headerRow.forEach((cell, i) => {
    const h = TEMPLATE_HEADERS.find((x) => norm(x) === norm(cell));
    if (h && index[h] === undefined) index[h] = i;
  });
  const issues = REQUIRED_HEADERS.filter((h) => index[h] === undefined).map((h) => ({ row: 1, message: `Missing required column "${h}"` }));
  return { index, issues };
}

export interface ParsedTeachingSheet {
  tree: TeachingPlanTree;
  issues: TeachingIssue[];
  rowCount: number;
  totals: TeachingTotals;
}

const emptyTree = (): TeachingPlanTree => ({ modules: [] });

/**
 * Turns spreadsheet rows (first row = header, one row per subtopic) into a tree. Nothing is dropped silently: every
 * problem row is reported with its row number, and rows with problems are left out of the tree. Repeated Module and
 * Topic values are grouped; modules, topics and subtopics keep the order of their first appearance.
 */
export function parseTeachingRows(rows: readonly (readonly string[])[]): ParsedTeachingSheet {
  const empty = emptyTree();
  if (rows.length === 0) return { tree: empty, issues: [{ message: "The file is empty" }], rowCount: 0, totals: treeTotals(empty) };
  const { index, issues } = mapHeaders(rows[0]);
  if (issues.length) return { tree: empty, issues, rowCount: 0, totals: treeTotals(empty) };

  const cell = (r: readonly string[], h: Header) => (index[h] === undefined ? "" : (r[index[h] as number] ?? "").trim());
  const tree = emptyTree();
  const firstSeen = new Map<string, { row: number; lecture: number }>();
  const lectureTypes = new Map<number, { type: TeachingLectureType; row: number }>();
  let rowCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (r.every((c) => !c.trim())) continue;
    const row = i + 1;
    rowCount++;
    const problems: string[] = [];
    const moduleTitle = cell(r, "Module");
    const topicName = cell(r, "Topic");
    const name = cell(r, "Subtopic");
    const description = cell(r, "Description");
    if (!moduleTitle) problems.push("Module is required");
    if (!topicName) problems.push("Topic is required");
    if (!name) problems.push("Subtopic is required");
    for (const [label, value, max] of [["Module", moduleTitle, 200], ["Topic", topicName, 200], ["Subtopic", name, 200], ["Description", description, 1000]] as const) {
      if (value.length > max) problems.push(`${label} is longer than ${max} characters`);
    }
    const rawLecture = cell(r, "Planned Lecture");
    const lecture = Number(rawLecture);
    if (!rawLecture) problems.push("Planned Lecture is required");
    else if (!Number.isInteger(lecture) || lecture < 1 || lecture > MAX_LECTURES) problems.push(`Planned Lecture must be a whole number from 1 to ${MAX_LECTURES} (found "${rawLecture}")`);
    const rawType = norm(cell(r, "Lecture Type"));
    const type: TeachingLectureType | null = rawType === "theory" ? "THEORY" : rawType === "practical" ? "PRACTICAL" : null;
    if (!rawType) problems.push("Lecture Type is required (Theory or Practical)");
    else if (!type) problems.push(`Lecture Type must be Theory or Practical (found "${cell(r, "Lecture Type")}")`);
    if (problems.length || !type) {
      for (const message of problems) issues.push({ row, message });
      continue;
    }

    const where = `${moduleTitle} › ${topicName} › ${name}`;
    const dupKey = [norm(moduleTitle), norm(topicName), norm(name)].join("|");
    const earlier = firstSeen.get(dupKey);
    if (earlier) {
      issues.push({
        row,
        path: where,
        message: earlier.lecture === lecture ? `Duplicate subtopic "${name}"; it already appears on row ${earlier.row}` : `Subtopic "${name}" is assigned to lecture ${earlier.lecture} on row ${earlier.row} and to lecture ${lecture} here; assign it once`,
      });
      continue;
    }
    const known = lectureTypes.get(lecture);
    if (known && known.type !== type) {
      issues.push({ row, path: where, message: `Lecture ${lecture} is ${LECTURE_TYPE_LABELS[known.type]} on row ${known.row} but ${LECTURE_TYPE_LABELS[type]} here; a lecture has one type` });
      continue;
    }
    firstSeen.set(dupKey, { row, lecture });
    if (!known) lectureTypes.set(lecture, { type, row });

    let mod = tree.modules.find((m) => norm(m.title) === norm(moduleTitle));
    if (!mod) {
      mod = { title: moduleTitle, topics: [] };
      tree.modules.push(mod);
    }
    let topic = mod.topics.find((t) => norm(t.name) === norm(topicName));
    if (!topic) {
      topic = { name: topicName, type, subtopics: [] };
      mod.topics.push(topic);
    }
    topic.subtopics.push({ name, type, plannedLecture: lecture, ...(description ? { description } : {}) });
  }

  if (rowCount === 0) issues.push({ message: "The file has a header but no subtopic rows" });
  for (const issue of [...validateTree(tree), ...numberingIssues(tree)]) if (!issues.some((x) => x.message === issue.message)) issues.push(issue);
  return { tree, issues, rowCount, totals: treeTotals(tree) };
}

/** Flat spreadsheet rows (without header), one per subtopic, in teaching order; the inverse of `parseTeachingRows`. */
export function treeToRows(tree: TeachingPlanTree): (string | number)[][] {
  return flattenTree(tree).map(({ subtopic, topic, module }) => [module.title, topic.name, subtopic.name, subtopic.plannedLecture, LECTURE_TYPE_LABELS[subtopic.type], subtopic.description ?? ""]);
}

// Reconciliation ---------------------------------------------------------------------------------------

export interface ReconciliationResult {
  ok: boolean;
  /** Lectures the subtopics' planned lecture assignments require. */
  plan: DemandCount;
  /** Lecture demand the scheduling engine sees (planned sessions). */
  demand: DemandCount;
  messages: string[];
}

/**
 * Compares the lectures the subtopic assignments require with the lecture demand the timetable engine will schedule.
 * Neither side is chosen silently: any difference is an error that must be fixed before generating a timetable.
 */
export function reconcileDemand(plan: DemandCount, demand: DemandCount): ReconciliationResult {
  const messages: string[] = [];
  if (plan.theory !== demand.theory) messages.push(`Theory: the teaching plan needs ${plan.theory} planned lecture(s) but ${demand.theory} are planned for scheduling`);
  if (plan.practical !== demand.practical) messages.push(`Practical: the teaching plan needs ${plan.practical} planned lecture(s) but ${demand.practical} are planned for scheduling`);
  return { ok: messages.length === 0, plan, demand, messages };
}
