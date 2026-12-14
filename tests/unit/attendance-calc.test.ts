import { describe, expect, it } from "vitest";
import { addTally, attendancePercent, evaluateEligibility, isAttended, resolveThreshold, type ThresholdCandidate } from "@/modules/attendance/calc";
import { correctionSchema, thresholdSchema } from "@/modules/attendance/schemas";

const d = (s: string) => new Date(s);
const th = (over: Partial<ThresholdCandidate>): ThresholdCandidate => ({
  level: "INSTITUTION",
  departmentId: null,
  programId: null,
  admissionYear: null,
  subjectId: null,
  minPercent: 75,
  effectiveFrom: d("2026-01-01"),
  effectiveTo: null,
  ...over,
});

describe("attendancePercent", () => {
  it("returns null with no conducted sessions", () => {
    expect(attendancePercent(0, 0)).toBeNull();
  });
  it("rounds half up to two decimals", () => {
    expect(attendancePercent(2, 3)).toBe(66.67);
    expect(attendancePercent(1, 8)).toBe(12.5);
    expect(attendancePercent(1, 16)).toBe(6.25);
    expect(attendancePercent(1, 32)).toBe(3.13);
    expect(attendancePercent(20, 20)).toBe(100);
    expect(attendancePercent(0, 5)).toBe(0);
  });
});

describe("isAttended", () => {
  it("counts present and late only", () => {
    expect(isAttended("PRESENT")).toBe(true);
    expect(isAttended("LATE")).toBe(true);
    expect(isAttended("ABSENT")).toBe(false);
    expect(isAttended("EXCUSED")).toBe(false);
  });
});

describe("evaluateEligibility", () => {
  it("is not evaluated with zero sessions, even with a threshold", () => {
    expect(evaluateEligibility(0, 0, 75)).toEqual({ status: "NOT_EVALUATED", reason: "NO_SESSIONS" });
  });
  it("is not evaluated without a threshold", () => {
    expect(evaluateEligibility(5, 10, null)).toEqual({ status: "NOT_EVALUATED", reason: "NO_THRESHOLD" });
  });
  it("treats exactly the threshold as eligible and just under as below", () => {
    expect(evaluateEligibility(15, 20, 75).status).toBe("ELIGIBLE");
    expect(evaluateEligibility(14, 20, 75).status).toBe("BELOW_THRESHOLD");
    expect(evaluateEligibility(3, 4, 75).status).toBe("ELIGIBLE");
  });
  it("compares exactly, not on the rounded percentage", () => {
    // 74.996% would round to 75.00 but is below 75
    expect(evaluateEligibility(74996, 100000, 75).status).toBe("BELOW_THRESHOLD");
  });
});

describe("resolveThreshold", () => {
  const rows = [
    th({ level: "INSTITUTION", minPercent: 60 }),
    th({ level: "DEPARTMENT", departmentId: "dep", minPercent: 70 }),
    th({ level: "PROGRAM", programId: "prog", admissionYear: 2025, minPercent: 75 }),
    th({ level: "SUBJECT", subjectId: "sub", minPercent: 80 }),
  ];
  const ctx = { departmentId: "dep", programId: "prog", admissionYear: 2025, subjectId: "sub" };

  it("prefers the most specific scope", () => {
    expect(resolveThreshold(rows, ctx, d("2026-06-01"))?.minPercent).toBe(80);
    expect(resolveThreshold(rows, { ...ctx, subjectId: "other" }, d("2026-06-01"))?.minPercent).toBe(75);
    expect(resolveThreshold(rows, { departmentId: "dep" }, d("2026-06-01"))?.minPercent).toBe(70);
    expect(resolveThreshold(rows, { departmentId: "x" }, d("2026-06-01"))?.minPercent).toBe(60);
  });
  it("can exclude levels", () => {
    expect(resolveThreshold(rows, ctx, d("2026-06-01"), ["DEPARTMENT", "INSTITUTION"])?.minPercent).toBe(70);
  });
  it("returns null when none applies", () => {
    expect(resolveThreshold([], ctx)).toBeNull();
  });
  it("honours effective dates for history", () => {
    const history = [
      th({ minPercent: 65, effectiveFrom: d("2026-01-01"), effectiveTo: d("2026-03-01") }),
      th({ minPercent: 75, effectiveFrom: d("2026-03-01") }),
    ];
    expect(resolveThreshold(history, ctx, d("2026-02-01"))?.minPercent).toBe(65);
    expect(resolveThreshold(history, ctx, d("2026-03-01"))?.minPercent).toBe(75);
    expect(resolveThreshold(history, ctx, d("2025-12-01"))).toBeNull();
  });
});

describe("addTally", () => {
  it("sums attended and conducted", () => {
    expect(addTally({ attended: 1, conducted: 2 }, { attended: 3, conducted: 4 })).toEqual({ attended: 4, conducted: 6 });
  });
});

describe("attendance schemas", () => {
  it("requires a meaningful correction reason", () => {
    expect(correctionSchema.safeParse({ studentId: "s", status: "ABSENT", reason: "no" }).success).toBe(false);
    expect(correctionSchema.safeParse({ studentId: "s", status: "ABSENT", reason: "Marked wrongly" }).success).toBe(true);
  });
  it("requires a scope target matching the level and a valid percent", () => {
    const id = "6f1c1e0e-8d3c-4c55-9a3e-3d2f6f3b9a11";
    expect(thresholdSchema.safeParse({ level: "INSTITUTION", minPercent: 75 }).success).toBe(true);
    expect(thresholdSchema.safeParse({ level: "DEPARTMENT", minPercent: 75 }).success).toBe(false);
    expect(thresholdSchema.safeParse({ level: "INSTITUTION", departmentId: id, minPercent: 75 }).success).toBe(false);
    expect(thresholdSchema.safeParse({ level: "BATCH", batchId: id, minPercent: 101 }).success).toBe(false);
    expect(thresholdSchema.safeParse({ level: "BATCH", batchId: id, minPercent: 75.555 }).success).toBe(false);
  });
});
