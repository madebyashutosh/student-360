import { describe, expect, it } from "vitest";
import { placementCreateSchema, placementUpdateSchema, reviewSchema } from "@/modules/placements";
import { decide, normalizeKey, summarize, type OverviewRow } from "@/modules/placements";

const row = (over: Partial<OverviewRow>): OverviewRow => ({
  studentId: "s1",
  companyKey: "acme",
  companyName: "Acme",
  offerYear: 2025,
  status: "OFFERED",
  verificationStatus: "VERIFIED",
  departmentId: "d1",
  departmentName: "CSE",
  ...over,
});

describe("placement statistics", () => {
  it("counts records and unique placed students separately", () => {
    const o = summarize([
      row({ studentId: "s1" }),
      row({ studentId: "s1", companyKey: "globex", companyName: "Globex", status: "ACCEPTED" }),
      row({ studentId: "s2", status: "DECLINED" }),
      row({ studentId: "s3", verificationStatus: "REJECTED" }),
      row({ studentId: "s4", verificationStatus: "PENDING", offerYear: 2024 }),
    ]);
    expect(o.totalRecords).toBe(5);
    expect(o.placedStudents).toBe(2);
    expect(o.verifiedRecords).toBe(3);
    expect(o.pendingRecords).toBe(1);
    expect(o.verification.find((v) => v.status === "REJECTED")?.count).toBe(1);
    expect(o.byYear.map((y) => [y.key, y.records, y.students])).toEqual([["2025", 4, 1], ["2024", 1, 1]]);
    expect(o.byCompany[0]).toMatchObject({ key: "acme", records: 4, students: 2 });
    expect(o.byDepartment).toHaveLength(1);
  });

  it("is empty for no records", () => {
    expect(summarize([])).toMatchObject({ totalRecords: 0, placedStudents: 0, byYear: [], byCompany: [] });
  });
});

describe("verification transitions", () => {
  it("allows any decision on pending records and withdrawal of verification only", () => {
    expect(decide("PENDING", "VERIFY")?.to).toBe("VERIFIED");
    expect(decide("PENDING", "REQUEST_CORRECTION")?.to).toBe("CORRECTION_REQUESTED");
    expect(decide("VERIFIED", "REJECT")?.to).toBe("REJECTED");
    expect(decide("VERIFIED", "VERIFY")).toBeNull();
    expect(decide("REJECTED", "VERIFY")).toBeNull();
    expect(decide("CORRECTION_REQUESTED", "VERIFY")).toBeNull();
  });

  it("requires remarks to reject or request a correction", () => {
    expect(reviewSchema.safeParse({ decision: "VERIFY" }).success).toBe(true);
    expect(reviewSchema.safeParse({ decision: "REJECT" }).success).toBe(false);
    expect(reviewSchema.safeParse({ decision: "REQUEST_CORRECTION", remarks: "Wrong year" }).success).toBe(true);
  });
});

describe("placement input rules", () => {
  const base = { studentId: "u1", companyName: "  Acme   Corp ", designation: "Engineer", status: "OFFERED", offerYear: 2025 };

  it("normalizes names for grouping", () => {
    expect(normalizeKey("  Acme   CORP ")).toBe("acme corp");
  });

  it("keeps offer and joining year separate and ordered", () => {
    expect(placementCreateSchema.safeParse({ ...base, joiningYear: 2026 }).success).toBe(true);
    expect(placementCreateSchema.safeParse({ ...base, joiningYear: 2024 }).success).toBe(false);
    expect(placementCreateSchema.safeParse({ ...base, status: "JOINED" }).success).toBe(false);
    expect(placementCreateSchema.safeParse({ ...base, status: "JOINED", joiningYear: 2025 }).success).toBe(true);
  });

  it("requires a student and sane years and package", () => {
    expect(placementCreateSchema.safeParse({ ...base, studentId: undefined }).success).toBe(false);
    expect(placementCreateSchema.safeParse({ ...base, institutionalId: "ID1", studentId: undefined }).success).toBe(true);
    expect(placementCreateSchema.safeParse({ ...base, offerYear: 1980 }).success).toBe(false);
    expect(placementCreateSchema.safeParse({ ...base, offerYear: 2999 }).success).toBe(false);
    expect(placementCreateSchema.safeParse({ ...base, ctcLpa: -3 }).success).toBe(false);
    expect(placementCreateSchema.parse({ ...base, ctcLpa: "12.345" }).ctcLpa).toBe(12.35);
    expect(placementUpdateSchema.safeParse({}).success).toBe(false);
  });
});
