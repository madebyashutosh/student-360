import { describe, expect, it } from "vitest";
import { profileTabs, resolveTab } from "@/components/students/overview/profile-tabs";

const all = new Set(["academics", "attendance", "mentoring", "events", "recognition-conduct", "placements"]);

describe("profile tabs", () => {
  it("consolidates module sections into seven tabs", () => {
    expect(profileTabs(all).map((t) => t.id)).toEqual(["overview", "personal", "academics", "mentoring", "engagement", "placement", "more"]);
  });

  it("offers a merged tab when either of its modules is reachable, and omits it when neither is", () => {
    expect(profileTabs(new Set(["attendance"])).map((t) => t.id)).toContain("academics");
    expect(profileTabs(new Set(["recognition-conduct"])).map((t) => t.id)).toContain("engagement");
    expect(profileTabs(new Set()).map((t) => t.id)).toEqual(["overview", "personal", "more"]);
  });

  it("keeps every previous tab id working", () => {
    const tabs = profileTabs(all);
    const resolved = Object.fromEntries(["contacts", "attendance", "events", "recognition", "references", "timeline", "academics", "mentoring", "placement", "personal"].map((t) => [t, resolveTab(t, tabs)]));
    expect(resolved).toEqual({ contacts: "personal", attendance: "academics", events: "engagement", recognition: "engagement", references: "more", timeline: "more", academics: "academics", mentoring: "mentoring", placement: "placement", personal: "personal" });
  });

  it("does not open a section the viewer cannot reach", () => {
    expect(resolveTab("events", profileTabs(new Set(["academics"])))).toBe("overview");
    expect(resolveTab("nonsense", profileTabs(all))).toBe("overview");
  });
});
