import { describe, expect, it } from "vitest";
import { academicPeriodLabel, mergeActions, type ActionItem } from "@/modules/dashboard";

const item = (over: Partial<ActionItem>): ActionItem => ({ key: "k", title: "t", count: 1, priority: 2, href: "/x", cta: "Open", ...over });

describe("Action Centre merging", () => {
  it("keeps one entry per key, preferring the more urgent, then the larger", () => {
    const merged = mergeActions([
      item({ key: "a", count: 2, priority: 2 }),
      item({ key: "a", count: 9, priority: 1 }),
      item({ key: "b", count: 3 }),
      item({ key: "b", count: 5 }),
    ]);
    expect(merged.map((m) => [m.key, m.count])).toEqual([["a", 9], ["b", 5]]);
  });

  it("drops empty items and orders overdue, then priority, then earliest due date", () => {
    const merged = mergeActions([
      item({ key: "low", priority: 3, title: "low" }),
      item({ key: "none", count: 0 }),
      item({ key: "soon", priority: 1, due: "2026-12-24" }),
      item({ key: "late", priority: 2, overdue: true, due: "2026-12-10" }),
      item({ key: "later", priority: 1, due: "2026-12-30" }),
    ]);
    expect(merged.map((m) => m.key)).toEqual(["late", "soon", "later", "low"]);
  });
});

describe("academic period label", () => {
  it("names the academic year and term from the date", () => {
    expect(academicPeriodLabel(new Date("2026-12-22T00:00:00Z"))).toBe("Academic year 2026-27 · Odd term");
    expect(academicPeriodLabel(new Date("2027-03-10T00:00:00Z"))).toBe("Academic year 2026-27 · Even term");
    expect(academicPeriodLabel(new Date("2027-01-15T00:00:00Z"))).toBe("Academic year 2026-27 · Odd term");
  });
});
