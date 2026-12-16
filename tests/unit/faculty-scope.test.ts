import { describe, expect, it } from "vitest";
import type { Actor } from "@/lib/permissions/types";
import { isFacultyOnly, isStudentOnly } from "@/modules/academic-operations/scope";

const actor = (...roles: Actor["roles"]): Actor => ({ userId: "u1", roles, email: "u@example.edu" });

describe("isFacultyOnly", () => {
  it("is true for faculty whose only schedule grant is the FACULTY role", () => {
    expect(isFacultyOnly(actor("FACULTY"))).toBe(true);
    expect(isFacultyOnly(actor("FACULTY", "MENTOR"))).toBe(true);
  });

  it("is lifted by any role with department-wide or institution-wide schedule access", () => {
    expect(isFacultyOnly(actor("FACULTY", "ACADEMIC_COORDINATOR"))).toBe(false);
    expect(isFacultyOnly(actor("FACULTY", "HOD_DEAN"))).toBe(false);
    expect(isFacultyOnly(actor("FACULTY", "ADMINISTRATOR"))).toBe(false);
  });

  it("is false for everyone who is not faculty", () => {
    expect(isFacultyOnly(actor("ACADEMIC_COORDINATOR"))).toBe(false);
    expect(isFacultyOnly(actor("STUDENT"))).toBe(false);
    expect(isStudentOnly(actor("FACULTY"))).toBe(false);
  });
});
