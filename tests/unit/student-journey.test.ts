import { describe, expect, it } from "vitest";
import { buildJourney, type JourneyInput } from "@/components/students/overview/journey";
import type { AchievementView, ParticipationView } from "@/modules/events";
import type { PlacementView } from "@/modules/placements/shared";
import type { RecognitionView } from "@/modules/recognition/shared";

const base: JourneyInput = { admissionDate: new Date("2022-08-01"), admissionYear: 2022, semesters: [], achievements: [], recognitions: [], participations: [], placements: [] };
const ach = (o: Partial<AchievementView>) => ({ id: "a", title: "Won", category: "TECHNICAL", status: "APPROVED", achievementDate: new Date("2024-02-01"), ...o }) as AchievementView;
const rec = (o: Partial<RecognitionView>) => ({ id: "r", title: "Award", status: "ACTIVE", recognitionDate: new Date("2024-03-01"), category: { id: "c", name: "Leadership" }, ...o }) as RecognitionView;
const part = (o: Partial<ParticipationView>) => ({ id: "p", verificationStatus: "APPROVED", participationDate: new Date("2023-05-01"), event: { name: "Fest" }, result: null, position: null, ...o }) as ParticipationView;
const place = (o: Partial<PlacementView>) => ({ id: "pl", companyName: "Acme", designation: "SDE", status: "OFFERED", offerYear: 2025, verificationStatus: "VERIFIED", ...o }) as PlacementView;

describe("buildJourney", () => {
  it("has only the admission milestone for a new student", () => {
    expect(buildJourney(base).map((i) => i.id)).toEqual(["admission"]);
  });

  it("omits unverified, withdrawn, declined and rejected records", () => {
    const items = buildJourney({
      ...base,
      achievements: [ach({ id: "x", status: "PENDING_VERIFICATION" })],
      recognitions: [rec({ id: "x", status: "WITHDRAWN" })],
      participations: [part({ id: "x", verificationStatus: "UNDER_REVIEW" })],
      placements: [place({ id: "x", status: "DECLINED" }), place({ id: "y", verificationStatus: "PENDING" })],
    });
    expect(items.map((i) => i.id)).toEqual(["admission"]);
  });

  it("orders newest first, marks placement as year-precision and tags certifications", () => {
    const items = buildJourney({ ...base, achievements: [ach({ id: "c", category: "CERTIFICATION" })], recognitions: [rec({})], placements: [place({})] });
    expect(items.map((i) => i.id)).toEqual(["pl-pl", "r-r", "a-c", "admission"]);
    expect(items[0].precision).toBe("year");
    expect(items[2].kind).toBe("certification");
  });

  it("adds mentor assignments with only the date and the mentor's name", () => {
    const items = buildJourney({ ...base, mentorAssignments: [{ id: "m1", assignedAt: new Date("2023-01-10"), mentorName: "Dr. Rao" }] });
    const m = items.find((i) => i.id === "m-m1");
    expect(m).toMatchObject({ kind: "mentoring", title: "Mentor assigned", detail: "Dr. Rao", precision: "day" });
  });
});
