import { describe, expect, it } from "vitest";
import { ACHIEVEMENT_STATUSES_FOR, VERIFICATION_STATES, fromAchievementStatus, fromPlacementStatus, sourceFromAchievement } from "@/modules/verification/shared";
import { AUDIT_RESTRICTED_TARGETS, AUDIT_TARGET_TYPES } from "@/modules/audit/shared";
import { MODULE_DEFINITIONS, presetFor } from "@/modules/access/registry";
import { ROLES } from "@/modules/access/shared";

describe("common verification vocabulary", () => {
  it("maps every achievement status onto one common state and back", () => {
    expect(fromAchievementStatus("PENDING_VERIFICATION")).toBe("PENDING");
    expect(fromAchievementStatus("UNDER_REVIEW")).toBe("PENDING");
    expect(fromAchievementStatus("APPROVED")).toBe("VERIFIED");
    for (const state of VERIFICATION_STATES) {
      for (const status of ACHIEVEMENT_STATUSES_FOR[state]) expect(fromAchievementStatus(status)).toBe(state);
    }
    // No status is counted under two states.
    const all = VERIFICATION_STATES.flatMap((s) => ACHIEVEMENT_STATUSES_FOR[s]);
    expect(new Set(all).size).toBe(all.length);
  });

  it("keeps placement statuses unchanged and derives achievement provenance from the existing column", () => {
    expect(fromPlacementStatus("CORRECTION_REQUESTED")).toBe("CORRECTION_REQUESTED");
    expect(sourceFromAchievement("STUDENT")).toBe("STUDENT_SUBMISSION");
    expect(sourceFromAchievement("STAFF")).toBe("OFFICIAL_STAFF");
  });
});

describe("governance registry", () => {
  it("offers the verification module only to reviewers and never to students", () => {
    expect(MODULE_DEFINITIONS.find((m) => m.key === "verification")).toMatchObject({ category: "GOVERNANCE", actions: ["VIEW"] });
    const holders = ROLES.filter((r) => presetFor(r, "verification").includes("VIEW"));
    expect(holders.sort()).toEqual(["ADMINISTRATOR", "EVENTS_COORDINATOR", "FACULTY", "HOD_DEAN", "PLACEMENT_STAFF"]);
  });

  it("hides administration and conduct entries from department-scoped audit viewers", () => {
    for (const t of ["USER", "ROLE", "MODULE", "CONDUCT", "AUDIT"] as const) expect(AUDIT_RESTRICTED_TARGETS).toContain(t);
    expect(AUDIT_TARGET_TYPES).toContain("PLACEMENTS");
  });
});
