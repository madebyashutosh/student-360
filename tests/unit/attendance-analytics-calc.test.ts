import { describe, expect, it } from "vitest";
import { distribution, groupBy, overall, studentStats, trend, weekStart, type SessionFact } from "@/modules/attendance/analytics-calc";

const fact = (id: string, date: string, marks: [string, "PRESENT" | "ABSENT" | "LATE" | "EXCUSED"][], over: Partial<SessionFact> = {}): SessionFact => ({
  id, date, subjectId: "sub", subjectCode: "CS1", subjectName: "Algorithms", sectionId: "sec", sectionName: "A", programId: "p", programName: "BTech", departmentId: "d", batch: 2024,
  records: marks.map(([studentId, status]) => ({ studentId, status })), ...over,
});

describe("attendance analytics calculations", () => {
  const facts = [
    fact("1", "2025-02-03", [["a", "PRESENT"], ["b", "ABSENT"]]),
    fact("2", "2025-02-05", [["a", "LATE"], ["b", "PRESENT"]]),
    fact("3", "2025-03-04", [["a", "ABSENT"], ["b", "EXCUSED"]]),
  ];

  it("counts present and late as attended and everything else as not", () => {
    expect(overall(facts)).toEqual({ attended: 3, marked: 6, percent: 50 });
  });

  it("buckets by Monday week and by month", () => {
    expect(weekStart("2025-02-09")).toBe("2025-02-03");
    expect(trend(facts, "week").map((p) => [p.period, p.sessions, p.percent])).toEqual([["2025-02-03", 2, 75], ["2025-03-03", 1, 0]]);
    expect(trend(facts, "month").map((p) => p.period)).toEqual(["2025-02", "2025-03"]);
  });

  it("flags only students strictly below the threshold, and never when none applies", () => {
    const stats = studentStats(facts, () => 60, null);
    expect(stats.find((s) => s.studentId === "a")).toMatchObject({ percent: 66.67, below: false });
    expect(stats.find((s) => s.studentId === "b")).toMatchObject({ percent: 33.33, below: true });
    expect(studentStats(facts, () => null, null).some((s) => s.below)).toBe(false);
    expect(studentStats(facts, () => 60, 30).some((s) => s.below)).toBe(false);
  });

  it("counts a student once per group and puts every student in exactly one band", () => {
    const stats = new Map(studentStats(facts, () => 60, null).map((s) => [s.studentId, s]));
    const rows = groupBy(facts, (f) => ({ key: f.sectionId, label: f.sectionName }), stats);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ sessions: 3, students: 2, below: 1 });
    expect(distribution([10, 55, 75, 100, 90]).reduce((n, b) => n + b.count, 0)).toBe(5);
  });
});
