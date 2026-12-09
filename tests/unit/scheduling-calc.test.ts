import { describe, expect, it } from "vitest";
import { DEFAULT_ALERT_CONFIG, capacityShortfall, classifyHealth, summarizeProgress, weeklySeries, type SessionFact } from "@/modules/academic-operations/calc";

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

describe("weeklySeries", () => {
  it("buckets by week, filling empty weeks", () => {
    const series = weeklySeries(
      [fact({ status: "COMPLETED", actualDate: "2030-01-08" }), fact({ plannedSessionId: "p2", status: "CANCELLED", date: "2030-01-22", originalDate: "2030-01-22" })],
      ["2030-01-15"],
      { start: "2030-01-07", end: "2030-01-27" },
    );
    expect(series.map((w) => w.weekStart)).toEqual(["2030-01-07", "2030-01-14", "2030-01-21"]);
    expect(series[0]).toMatchObject({ planned: 1, completed: 1 });
    expect(series[1].rescheduled).toBe(1);
    expect(series[2]).toMatchObject({ cancelled: 1, planned: 1 });
  });
});
