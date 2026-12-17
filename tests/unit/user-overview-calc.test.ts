import { describe, expect, it } from "vitest";
import { bucketByMonth } from "@/modules/users/overview-calc";

describe("bucketByMonth", () => {
  const now = new Date("2026-03-15T10:00:00Z");

  it("returns an oldest-first window with empty months included", () => {
    const buckets = bucketByMonth([], now, 6);
    expect(buckets.map((b) => b.key)).toEqual(["2025-10", "2025-11", "2025-12", "2026-01", "2026-02", "2026-03"]);
    expect(buckets.every((b) => b.count === 0)).toBe(true);
  });

  it("counts per month and ignores dates outside the window", () => {
    const dates = [
      new Date("2026-03-01T00:00:00Z"),
      new Date("2026-03-31T23:59:59Z"),
      new Date("2026-01-10T00:00:00Z"),
      new Date("2025-09-30T23:59:59Z"),
    ];
    const counts = Object.fromEntries(bucketByMonth(dates, now, 6).map((b) => [b.key, b.count]));
    expect(counts["2026-03"]).toBe(2);
    expect(counts["2026-01"]).toBe(1);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(3);
  });
});
