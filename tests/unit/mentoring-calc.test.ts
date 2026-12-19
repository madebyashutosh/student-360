import { describe, expect, it } from "vitest";
import { can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { buildBreakdown, dateOnlySchema, followUpState, needsAttention, todayUtc } from "@/modules/mentoring";

const day = (offset: number) => new Date(todayUtc().getTime() + offset * 86_400_000);

describe("follow-up state", () => {
  it("flags only pending follow-ups before today as overdue", () => {
    expect(followUpState({ status: "PENDING", dueDate: day(-1) })).toBe("OVERDUE");
    expect(followUpState({ status: "PENDING", dueDate: day(0) })).toBe("DUE_SOON");
    expect(followUpState({ status: "PENDING", dueDate: day(10) })).toBe("UPCOMING");
    expect(followUpState({ status: "COMPLETED", dueDate: day(-30) })).toBe("COMPLETED");
    expect(followUpState({ status: "CANCELLED", dueDate: day(-30) })).toBe("CANCELLED");
  });
});

describe("attention and breakdown", () => {
  it("needs attention for overdue follow-ups or open high-priority interventions", () => {
    expect(needsAttention(0, 0)).toBe(false);
    expect(needsAttention(1, 0)).toBe(true);
    expect(needsAttention(0, 1)).toBe(true);
  });

  it("groups students and counts mentors, interventions and overdue follow-ups per group", () => {
    const rows = buildBreakdown(
      [{ id: "a", key: "d1", label: "D1" }, { id: "b", key: "d1", label: "D1" }, { id: "c", key: "d2", label: "D2" }],
      new Set(["a", "c"]),
      new Set(["b"]),
      new Map([["a", 2]]),
    );
    expect(rows.find((r) => r.key === "d1")).toMatchObject({ students: 2, withMentor: 1, openInterventions: 1, overdueFollowUps: 2 });
    expect(rows.find((r) => r.key === "d2")).toMatchObject({ students: 1, withMentor: 1, openInterventions: 0, overdueFollowUps: 0 });
  });
});

describe("date input", () => {
  it("accepts real calendar dates only", () => {
    expect(dateOnlySchema.safeParse("2025-02-28").success).toBe(true);
    expect(dateOnlySchema.safeParse("2025-02-30").success).toBe(false);
    expect(dateOnlySchema.safeParse("28/02/2025").success).toBe(false);
  });
});

describe("mentoring grants", () => {
  const base = { userId: "u" } as const;
  it("gives students no mentoring access at all", () => {
    const student: Actor = { ...base, roles: ["STUDENT"], studentId: "s1" };
    for (const p of ["mentoring:read", "mentoring:write", "mentoring:confidential", "mentoring:assign", "mentoring:refer"] as const) {
      expect(can(student, p, { studentId: "s1" })).toBe(false);
    }
  });

  it("limits write and confidential access to assigned students for mentors, and assignment to administrators", () => {
    const mentor: Actor = { ...base, roles: ["MENTOR"], assignedStudentIds: ["s1"] };
    expect(can(mentor, "mentoring:write", { studentId: "s1" })).toBe(true);
    expect(can(mentor, "mentoring:confidential", { studentId: "s2" })).toBe(false);
    expect(can(mentor, "mentoring:assign", { studentId: "s1" })).toBe(false);
    expect(can({ ...base, roles: ["ADMINISTRATOR"] }, "mentoring:assign", { studentId: "s1" })).toBe(true);
  });

  it("lets faculty refer within their department without reading mentoring records", () => {
    const faculty: Actor = { ...base, roles: ["FACULTY"], departmentIds: ["d1"] };
    expect(can(faculty, "mentoring:refer", { studentId: "s1", departmentId: "d1" })).toBe(true);
    expect(can(faculty, "mentoring:refer", { studentId: "s1", departmentId: "d2" })).toBe(false);
    expect(can(faculty, "mentoring:read", { studentId: "s1", departmentId: "d1" })).toBe(false);
  });

  it("reads department records for HoD but never writes them", () => {
    const hod: Actor = { ...base, roles: ["HOD_DEAN"], departmentIds: ["d1"] };
    expect(can(hod, "mentoring:read", { departmentId: "d1" })).toBe(true);
    expect(can(hod, "mentoring:write", { departmentId: "d1" })).toBe(false);
  });
});
