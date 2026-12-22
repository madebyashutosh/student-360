import { describe, expect, it } from "vitest";
import { buildHighlights } from "@/components/students/highlights/highlights";
import type { AchievementView } from "@/modules/events";
import type { RecognitionView } from "@/modules/recognition/shared";

const achievement = (over: Partial<AchievementView>): AchievementView =>
  ({
    id: "a1", title: "Winner", category: "HACKATHON", level: "NATIONAL", status: "APPROVED", achievementDate: new Date("2025-03-01"),
    academicYear: "2024-25", description: null, eventName: null, organizer: null, position: null, awardDetails: null, isTeam: true,
    teamMembers: ["Private Name"], reviewRemarks: "internal remark", ...over,
  }) as AchievementView;

const recognition = (over: Partial<RecognitionView>): RecognitionView =>
  ({
    id: "r1", title: "Dean's list", status: "ACTIVE", recognitionDate: new Date("2025-05-01"), category: { id: "c", name: "Academic Excellence" },
    badge: { id: "b", name: "Gold" }, remarks: null, issuingAuthority: "Dean", issuingDepartment: null, withdrawnReason: "secret", ...over,
  }) as RecognitionView;

describe("buildHighlights", () => {
  it("returns nothing for a student without records", () => {
    expect(buildHighlights([], [])).toEqual([]);
  });

  it("keeps only approved achievements and active recognitions", () => {
    const result = buildHighlights(
      [achievement({ id: "ok" }), achievement({ id: "p", status: "PENDING_VERIFICATION" }), achievement({ id: "x", status: "REJECTED" })],
      [recognition({ id: "ok" }), recognition({ id: "w", status: "WITHDRAWN" })],
    );
    expect(result.map((h) => h.id).sort()).toEqual(["a-ok", "r-ok"]);
  });

  it("never leaks team members, reviewer remarks or withdrawal reasons", () => {
    const json = JSON.stringify(buildHighlights([achievement({})], [recognition({})]));
    expect(json).not.toContain("Private Name");
    expect(json).not.toContain("internal remark");
    expect(json).not.toContain("secret");
  });

  it("names the issuer from the record and never invents one", () => {
    const [a, r, none] = [
      buildHighlights([achievement({ organizer: "IEEE" })], [])[0],
      buildHighlights([], [recognition({ issuingAuthority: "Dean of Students" })])[0],
      buildHighlights([achievement({ organizer: null, eventName: null })], [])[0],
    ];
    expect([a.issuer, r.issuer, none.issuer]).toEqual(["IEEE", "Dean of Students", null]);
  });

  it("sorts newest first", () => {
    const result = buildHighlights([achievement({ id: "old", achievementDate: new Date("2024-01-01") })], [recognition({})]);
    expect(result.map((h) => h.id)).toEqual(["r-r1", "a-old"]);
  });
});
