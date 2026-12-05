import { describe, expect, it } from "vitest";
import { authorize, can } from "@/lib/permissions";
import type { Actor } from "@/lib/permissions/types";
import { AppError } from "@/lib/errors/app-error";

const student = (id: string): Actor => ({
  userId: `u-${id}`,
  roles: ["STUDENT"],
  studentId: id,
});

describe("permissions", () => {
  it("lets a student read only their own profile", () => {
    expect(can(student("s1"), "student:read", { studentId: "s1" })).toBe(true);
    expect(can(student("s1"), "student:read", { studentId: "s2" })).toBe(false);
  });

  it("limits mentors to assigned students", () => {
    const mentor: Actor = {
      userId: "m1",
      roles: ["MENTOR"],
      assignedStudentIds: ["s1"],
    };
    expect(can(mentor, "mentoring:read", { studentId: "s1" })).toBe(true);
    expect(can(mentor, "mentoring:read", { studentId: "s2" })).toBe(false);
    expect(can(mentor, "mentoring:read")).toBe(false);
  });

  it("restricts conduct records to admin and HoD within department", () => {
    const hod: Actor = { userId: "h", roles: ["HOD_DEAN"], departmentIds: ["d1"] };
    expect(can(hod, "conduct:read", { departmentId: "d1" })).toBe(true);
    expect(can(hod, "conduct:read", { departmentId: "d2" })).toBe(false);
    for (const role of ["STUDENT", "FACULTY", "MENTOR", "PLACEMENT_STAFF"] as const) {
      const actor: Actor = { userId: "x", roles: [role], studentId: "s1", departmentIds: ["d1"], assignedStudentIds: ["s1"] };
      expect(can(actor, "conduct:read", { studentId: "s1", departmentId: "d1" })).toBe(false);
    }
  });

  it("authorize throws FORBIDDEN", () => {
    expect(() => authorize(student("s1"), "conduct:read")).toThrow(AppError);
  });
});
