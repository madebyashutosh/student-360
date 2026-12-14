import { describe, expect, it } from "vitest";
import { ROLES, ROLE_META } from "@/modules/access";
import { presetFor } from "@/modules/access/registry";

describe("role labels and identifiers", () => {
  it("shows Faculty and HoD while keeping the stored role identifiers", () => {
    expect(ROLE_META.FACULTY.label).toBe("Faculty");
    expect(ROLE_META.HOD_DEAN.label).toBe("HoD");
    expect([...ROLES].sort()).toEqual(
      ["ACADEMIC_COORDINATOR", "ADMINISTRATOR", "EVENTS_COORDINATOR", "EXAMINATION_STAFF", "FACULTY", "HOD_DEAN", "MENTOR", "PLACEMENT_STAFF", "STUDENT"],
    );
  });

  it("has no duplicate role labels", () => {
    const labels = ROLES.map((r) => ROLE_META[r].label);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe("Academic Operations default presets", () => {
  it("gives Academic Coordinators full Academic Operations access by default", () => {
    expect(presetFor("ACADEMIC_COORDINATOR", "academic-operations").sort()).toEqual(["APPROVE", "CREATE", "EDIT", "MANAGE", "VIEW"].sort());
  });

  it("keeps the remaining Academic Coordinator presets and does not widen other roles", () => {
    expect(presetFor("ACADEMIC_COORDINATOR", "subject-management")).toContain("EDIT");
    expect(presetFor("ACADEMIC_COORDINATOR", "module-management")).toEqual([]);
    expect(presetFor("ACADEMIC_COORDINATOR", "user-management")).toEqual([]);
    expect(presetFor("ACADEMIC_COORDINATOR", "audit-logs")).toEqual([]);
    for (const role of ["MENTOR", "EXAMINATION_STAFF", "PLACEMENT_STAFF", "EVENTS_COORDINATOR"] as const) {
      expect(presetFor(role, "academic-operations"), role).toEqual([]);
    }
    // Students and HoD may only view; Faculty may view and edit.
    expect(presetFor("STUDENT", "academic-operations")).toEqual(["VIEW"]);
    expect(presetFor("HOD_DEAN", "academic-operations")).toEqual(["VIEW"]);
    expect(presetFor("FACULTY", "academic-operations")).toEqual(["VIEW", "EDIT"]);
  });
});
