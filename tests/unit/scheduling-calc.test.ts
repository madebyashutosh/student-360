import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_CONFIG, capacityShortfall, classifyHealth, sectionShortfall, summarizeProgress, type SessionFact } from "@/modules/academic-operations/calc";
import { weeklyPoints } from "@/modules/academic-operations/reporting-queries";

const fact = (over: Partial<SessionFact>): SessionFact => ({
  kind: "BASELINE",
  type: "THEORY",
  status: "SCHEDULED",
  plannedSessionId: "p1",
  date: "2030-01-07",
  originalDate: "2030-01-07",
  actualDate: null,
  ...over,
});

describe("summarizeProgress", () => {
  const planned = [
    { id: "p1", type: "THEORY" as const },
    { id: "p2", type: "THEORY" as const },
    { id: "p3", type: "PRACTICAL" as const },
  ];

  it("counts required, completed, pending and unscheduled from rows", () => {
    const result = summarizeProgress(planned, [fact({ status: "COMPLETED", actualDate: "2030-01-07" }), fact({ plannedSessionId: "p2", date: "2030-02-01", originalDate: "2030-02-01" })], "2030-01-10");
    expect(result.theory).toMatchObject({ required: 2, completed: 1, pending: 1, scheduled: 2, expected: 1 });
    expect(result.practical).toMatchObject({ required: 1, unscheduled: 1 });
    expect(result.total.required).toBe(3);
  });

  it("keeps extra classes out of the requirement and counts cancellations", () => {
    const result = summarizeProgress(
      planned,
      [fact({ kind: "EXTRA", plannedSessionId: null, status: "COMPLETED" }), fact({ status: "CANCELLED" }), fact({ status: "SCHEDULED", date: "2030-01-20", originalDate: "2030-01-07" })],
      "2030-01-10",
    );
    expect(result.theory.pending).toBe(2);
    expect(result.theory.extraCompleted).toBe(1);
    expect(result.theory.cancelled).toBe(1);
  });

  it("never lets completed extra classes count as required completion", () => {
    const extras = [1, 2, 3, 4].map(() => fact({ kind: "EXTRA", plannedSessionId: null, status: "COMPLETED" }));
    const result = summarizeProgress(planned, [fact({ status: "COMPLETED" }), ...extras], "2030-01-10");
    expect(result.total).toMatchObject({ required: 3, completed: 1, pending: 2, extraCompleted: 4, extraScheduled: 4 });
  });

  it("expects unscheduled sessions once their even-spread date has come, and not before", () => {
    const window = { start: "2030-01-01", end: "2030-01-31" };
    const ordered = planned.map((p, i) => ({ ...p, sequence: i + 1 }));
    // Spread dates: 01-01, 01-11, 01-21. Nothing is scheduled, yet two sessions were already due on 01-12.
    expect(summarizeProgress(ordered, [], "2030-01-12", window).total).toMatchObject({ expected: 2, unscheduled: 3 });
    expect(summarizeProgress(ordered, [], "2030-01-12", window).practical.expected).toBe(0);
    expect(summarizeProgress(ordered, [], "2029-12-31", window).total.expected).toBe(0);
    // Without the semester dates an unscheduled session has no due date.
    expect(summarizeProgress(ordered, [], "2030-01-12").total.expected).toBe(0);
  });

  it("dates a scheduled session by its first scheduled date, whatever the spread says", () => {
    const window = { start: "2030-01-01", end: "2030-01-31" };
    const ordered = planned.map((p, i) => ({ ...p, sequence: i + 1 }));
    const late = fact({ plannedSessionId: "p1", date: "2030-01-25", originalDate: "2030-01-25" });
    expect(summarizeProgress(ordered, [late], "2030-01-12", window).theory.expected).toBe(1);
  });

  it("flags past scheduled lectures nobody marked", () => {
    expect(summarizeProgress(planned, [fact({})], "2030-01-10").overdueUnmarked).toBe(1);
  });
});

describe("classifyHealth", () => {
  const base = { required: 10, completed: 5, expected: 5, cancelled: 0, unscheduled: 0, capacityShortfall: 0 };

  it("reports on track, attention and critical by the configured lag", () => {
    expect(classifyHealth(base, DEFAULT_ALERT_CONFIG).status).toBe("ON_TRACK");
    expect(classifyHealth({ ...base, expected: 6 }, DEFAULT_ALERT_CONFIG).status).toBe("ATTENTION");
    expect(classifyHealth({ ...base, expected: 8 }, DEFAULT_ALERT_CONFIG).status).toBe("CRITICAL");
    expect(classifyHealth({ ...base, expected: 8 }, { ...DEFAULT_ALERT_CONFIG, criticalBehindPercent: 50, attentionBehindPercent: 40 }).status).toBe("ON_TRACK");
  });

  it("handles unplanned and unscheduled subjects and capacity shortfalls", () => {
    expect(classifyHealth({ ...base, required: 0 }, DEFAULT_ALERT_CONFIG).status).toBe("NOT_PLANNED");
    expect(classifyHealth({ ...base, completed: 0, expected: 0, unscheduled: 10 }, DEFAULT_ALERT_CONFIG).status).toBe("NOT_SCHEDULED");
    expect(classifyHealth({ ...base, capacityShortfall: 2 }, DEFAULT_ALERT_CONFIG).status).toBe("CRITICAL");
    expect(classifyHealth({ ...base, cancelled: 3 }, DEFAULT_ALERT_CONFIG).status).toBe("CRITICAL");
  });
});

describe("capacityShortfall", () => {
  it("lets flexible slots absorb overflow of either type", () => {
    expect(capacityShortfall(3, 2, { theoryOnly: 1, practicalOnly: 1, any: 3 })).toBe(0);
    expect(capacityShortfall(3, 2, { theoryOnly: 1, practicalOnly: 1, any: 2 })).toBe(1);
    expect(capacityShortfall(0, 0, { theoryOnly: 0, practicalOnly: 0, any: 0 })).toBe(0);
  });
});

describe("weeklyPoints", () => {
  it("lays weekly counts over every week of the range, filling empty weeks", () => {
    const series = weeklyPoints(
      [{ week: "2030-01-07", metric: "planned", n: 1 }, { week: "2030-01-07", metric: "completed", n: 1 }, { week: "2030-01-14", metric: "rescheduled", n: 1 }, { week: "2030-01-21", metric: "cancelled", n: 1 }, { week: "2030-01-21", metric: "planned", n: 1 }],
      { start: "2030-01-07", end: "2030-01-27" },
    );
    expect(series.map((w) => w.weekStart)).toEqual(["2030-01-07", "2030-01-14", "2030-01-21"]);
    expect(series[0]).toMatchObject({ planned: 1, completed: 1 });
    expect(series[1].rescheduled).toBe(1);
    expect(series[2]).toMatchObject({ cancelled: 1, planned: 1 });
  });
});

describe("sectionShortfall", () => {
  const need = (planId: string, facultyId: string, theory: number, practical = 0) => ({ planId, facultyId, theory, practical });
  const free = (any: number, theoryOnly = 0, practicalOnly = 0) => ({ theoryOnly, practicalOnly, any });

  it("pools the subjects of a section, which the per-plan estimate missed", () => {
    const plans = [need("p1", "f1", 2), need("p2", "f2", 2)];
    // Each plan alone fits into three free slots; together they need four.
    expect(plans.map((p) => capacityShortfall(p.theory, p.practical, free(3)))).toEqual([0, 0]);
    const result = sectionShortfall(plans, free(3), () => free(3));
    expect(result.total).toBe(1);
    expect([...result.byPlan.values()].reduce((n, x) => n + x, 0)).toBe(1);
  });

  it("includes what one faculty member can teach across the section's subjects", () => {
    const plans = [need("p1", "f1", 2), need("p2", "f1", 2)];
    const result = sectionShortfall(plans, free(10), (id) => (id === "f1" ? free(2) : free(10)));
    expect(result.total).toBe(2);
    expect(result.byPlan.get("p1")).toBe(2);
    expect(result.byPlan.get("p2")).toBe(0);
  });

  it("respects theory and practical slots and reports nothing when everything fits", () => {
    expect(sectionShortfall([need("p1", "f1", 2, 2)], free(0, 2, 1), () => free(0, 2, 1)).total).toBe(1);
    expect(sectionShortfall([need("p1", "f1", 2, 1)], free(0, 2, 1), () => free(0, 2, 1)).total).toBe(0);
    expect(sectionShortfall([], free(0), () => free(0))).toEqual({ total: 0, byPlan: new Map() });
  });
});
