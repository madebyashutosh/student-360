import { describe, expect, it } from "vitest";
import {
  atRisk,
  moduleProgress,
  outOfOrderSubtopics,
  scheduleCompletion,
  syllabusCoverage,
  teachingPace,
  topicProgress,
  typeProgress,
  type SubtopicFact,
  type TopicFact,
} from "@/modules/academic-operations/teaching-calc";
import {
  TEMPLATE_HEADERS,
  deriveDemand,
  lectureGroups,
  parseTeachingRows,
  reconcileDemand,
  treeTotals,
  validateTree,
  type TeachingPlanTree,
} from "@/modules/subjects/teaching-shared";

const row = (...cells: (string | number)[]) => cells.map(String);
const header = [...TEMPLATE_HEADERS];

describe("teaching plan import parsing", () => {
  it("groups rows into modules, topics and subtopics and counts distinct lectures", () => {
    const parsed = parseTeachingRows([
      header,
      row("M1", "Intro DBMS", "What is DBMS?", 1, "Theory", ""),
      row("M1", "Intro DBMS", "File system vs DBMS", 1, "Theory", ""),
      row("M1", "Intro DBMS", "Advantages", 2, "Theory", ""),
      row("M1", "Architecture", "Three schema", 2, "Theory", ""),
      row("M1", "Architecture", "Data independence", 3, "Theory", ""),
      row("M2", "SQL lab", "DDL", 4, "Practical", ""),
    ]);
    expect(parsed.issues).toEqual([]);
    expect(parsed.totals).toMatchObject({ modules: 2, topics: 3, subtopics: 6, lectures: 4, theoryLectures: 3, practicalLectures: 1 });
  });

  it("reports every bad row instead of dropping it", () => {
    const parsed = parseTeachingRows([
      header,
      row("M1", "A", "S1", 1, "Theory", ""),
      row("M1", "A", "S1", 2, "Theory", ""),
      row("M1", "A", "S2", 2, "Lab", ""),
      row("M1", "A", "S3", "x", "Theory", ""),
      row("M1", "A", "", 1, "Theory", ""),
      row("M1", "", "S4", 1, "Theory", ""),
      row("M1", "A", "S5", 0, "Theory", ""),
      row("M1", "A", "S6", 1, "Practical", ""),
    ]);
    const rows = parsed.issues.map((i) => i.row);
    expect(rows).toEqual(expect.arrayContaining([3, 4, 5, 6, 7, 8, 9]));
    expect(parsed.issues.map((i) => i.message).join("|")).toMatch(/assign it once/i);
  });

  it("rejects a sheet without the required columns", () => {
    expect(parseTeachingRows([["Module", "Topic"], row("M", "T")]).issues[0].message).toMatch(/Missing required column/);
  });
});

const sub = (name: string, plannedLecture: number, type: "THEORY" | "PRACTICAL" = "THEORY") => ({ name, plannedLecture, type });
const tree: TeachingPlanTree = {
  modules: [
    {
      title: "M1",
      topics: [
        { name: "T1", type: "THEORY", subtopics: [sub("a", 1), sub("b", 1), sub("c", 2)] },
        { name: "T2", type: "THEORY", subtopics: [sub("d", 2), sub("e", 3)] },
      ],
    },
    { title: "M2", topics: [{ name: "Lab", type: "PRACTICAL", subtopics: [sub("f", 4, "PRACTICAL")] }] },
  ],
};

describe("lecture assignment", () => {
  it("lets one lecture hold several subtopics and several topics, and a topic span lectures", () => {
    const groups = lectureGroups(tree);
    expect(groups.map((g) => [g.number, g.subtopics.length])).toEqual([[1, 2], [2, 2], [3, 1], [4, 1]]);
    expect(new Set(groups[1].subtopics.map((s) => s.topic.name))).toEqual(new Set(["T1", "T2"]));
    expect(new Set(groups.filter((g) => g.subtopics.some((s) => s.topic.name === "T1")).map((g) => g.number))).toEqual(new Set([1, 2]));
  });

  it("derives lecture demand from the assignments only", () => {
    expect(deriveDemand(tree)).toEqual({ theory: 3, practical: 1 });
    expect(treeTotals(tree)).toMatchObject({ subtopics: 6, lectures: 4 });
  });

  it("rejects duplicate subtopics, a lecture mixing types, and invalid numbers", () => {
    const bad: TeachingPlanTree = { modules: [{ title: "M", topics: [{ name: "T", type: "THEORY", subtopics: [sub("a", 1), sub("a", 2), sub("p", 1, "PRACTICAL"), sub("z", 0)] }] }] };
    const messages = validateTree(bad).map((i) => i.message).join("|");
    expect(messages).toMatch(/assigned to both/i);
    expect(messages).toMatch(/mixes/i);
  });

  it("reconciles theory and practical demand without choosing a side", () => {
    expect(reconcileDemand({ theory: 7, practical: 2 }, { theory: 7, practical: 2 }).ok).toBe(true);
    const bad = reconcileDemand({ theory: 7, practical: 2 }, { theory: 6, practical: 3 });
    expect(bad.ok).toBe(false);
    expect(bad.messages).toHaveLength(2);
  });
});

const topics: TopicFact[] = ["T1", "T2", "T3"].map((name, i) => ({ id: `t${i + 1}`, sequence: i + 1, name, type: "THEORY", moduleTitle: i < 2 ? "M1" : "M2", archived: false }));
const fact = (id: string, topicId: string, sequence: number, lecture: number, done: boolean, extra: Partial<SubtopicFact> = {}): SubtopicFact => ({
  id, topicId, sequence, type: "THEORY", plannedLecture: lecture, plannedDate: `2030-01-${String(lecture).padStart(2, "0")}`,
  done, doneDate: done ? "2030-01-10" : null, partialSessions: 0, expectedSessions: 1, differentLecture: false, ...extra,
});

describe("progress metrics", () => {
  // 6 subtopics, 2 per topic, 2 per lecture. T1 done, T2 pending, T3 first one done early.
  const subs = [
    fact("a", "t1", 1, 1, true), fact("b", "t1", 2, 1, true),
    fact("c", "t2", 3, 2, false), fact("d", "t2", 4, 2, false),
    fact("e", "t3", 5, 3, true, { differentLecture: true }), fact("f", "t3", 6, 3, false),
  ];

  it("computes coverage from completed subtopics in any order", () => {
    expect(syllabusCoverage(subs)).toMatchObject({ total: 6, completed: 3, pending: 3, percent: 50, usesPartial: false });
  });

  it("weights partial progress only for multi-session subtopics, never reaching full credit", () => {
    const partial = subs.map((s) => (s.id === "c" ? { ...s, expectedSessions: 4, partialSessions: 2 } : s));
    const cov = syllabusCoverage(partial);
    expect(cov.usesPartial).toBe(true);
    expect(cov.weighted).toBe(3.5);
    expect(syllabusCoverage(partial.map((s) => (s.id === "c" ? { ...s, partialSessions: 9 } : s))).weighted).toBe(3.75);
  });

  it("flags subtopics taught while an earlier planned one is pending, and derives topic and module completion", () => {
    expect(outOfOrderSubtopics(subs)).toEqual(["e"]);
    const tp = topicProgress(topics, subs);
    expect(tp.map((t) => t.complete)).toEqual([true, false, false]);
    expect(moduleProgress(tp).find((m) => m.title === "M1")).toMatchObject({ completed: 2, total: 4, complete: false });
    expect(typeProgress(subs).THEORY).toMatchObject({ total: 6, completed: 3 });
  });

  it("measures pace against planned coverage, not lectures held", () => {
    const pace = teachingPace(subs, "2030-01-02");
    expect(pace).toMatchObject({ expectedSubtopics: 4, status: "BEHIND" });
    expect(teachingPace(subs, "2030-01-01")).toMatchObject({ expectedSubtopics: 2, status: "AHEAD" });
    expect(atRisk(pace, 50)).toHaveLength(1);
    expect(teachingPace(subs.map((s) => ({ ...s, plannedDate: null })), "2030-01-05").status).toBe("UNKNOWN");
  });

  it("keeps schedule completion separate from coverage and excludes cancelled lectures", () => {
    const result = scheduleCompletion([
      { kind: "BASELINE", status: "COMPLETED" },
      { kind: "BASELINE", status: "COMPLETED" },
      { kind: "BASELINE", status: "NOT_CONDUCTED" },
      { kind: "BASELINE", status: "CANCELLED" },
      { kind: "BASELINE", status: "SCHEDULED" },
      { kind: "EXTRA", status: "COMPLETED" },
    ]);
    expect(result).toEqual({ scheduled: 4, completed: 2, notConducted: 1, cancelled: 1, percent: 50 });
  });
});
