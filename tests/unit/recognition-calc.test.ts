import { describe, expect, it } from "vitest";
import { summarize } from "@/modules/recognition/overview";
import { badgeSchema, categorySchema, recognitionCreateSchema, recognitionStatusSchema } from "@/modules/recognition/schemas";

const row = (studentId: string, categoryId: string, extra: Partial<{ departmentId: string | null; departmentName: string | null; batch: number; year: number }> = {}) => ({
  studentId,
  categoryId,
  categoryName: `Category ${categoryId}`,
  departmentId: "d1",
  departmentName: "Computer Science",
  batch: 2022,
  year: 2026,
  ...extra,
});

describe("recognition statistics", () => {
  it("counts recognitions, but each student once as a recognized student", () => {
    const s = summarize([row("s1", "a"), row("s1", "b"), row("s2", "a")]);
    expect(s.total).toBe(3);
    expect(s.recognizedStudents).toBe(2);
  });

  it("orders categories by frequency, with the top five as most frequently awarded", () => {
    const rows = ["a", "a", "a", "b", "b", "c", "d", "e", "f", "g"].map((c, i) => row(`s${i}`, c));
    const s = summarize(rows);
    expect(s.byCategory[0]).toMatchObject({ key: "a", count: 3 });
    expect(s.topCategories).toHaveLength(5);
    expect(s.topCategories.map((c) => c.key).slice(0, 2)).toEqual(["a", "b"]);
  });

  it("groups by department, batch and year, with years and batches newest first", () => {
    const s = summarize([row("s1", "a", { year: 2024, batch: 2020 }), row("s2", "a", { year: 2026, batch: 2022 }), row("s3", "a", { departmentId: null, departmentName: null })]);
    expect(s.byYear.map((y) => y.key)).toEqual(["2026", "2024"]);
    expect(s.byBatch.map((b) => b.key)).toEqual(["2022", "2020"]);
    expect(s.byDepartment.find((d) => d.key === "none")?.label).toBe("No department");
  });

  it("is empty for an empty scope", () => {
    expect(summarize([])).toMatchObject({ total: 0, recognizedStudents: 0, byCategory: [], topCategories: [] });
  });
});

describe("recognition schemas", () => {
  const base = { studentId: "s1", categoryId: "0b8e0f40-2d51-4cf4-9d0a-6a0f1d6d6a11", title: "Gold medal", recognitionDate: "2020-01-01" };

  it("needs a student, a title and a date that is not in the future", () => {
    expect(recognitionCreateSchema.safeParse(base).success).toBe(true);
    expect(recognitionCreateSchema.safeParse({ ...base, studentId: undefined }).success).toBe(false);
    expect(recognitionCreateSchema.safeParse({ ...base, title: " " }).success).toBe(false);
    expect(recognitionCreateSchema.safeParse({ ...base, recognitionDate: "2999-01-01" }).success).toBe(false);
  });

  it("keeps the optional fields optional", () => {
    const parsed = recognitionCreateSchema.parse(base);
    expect(parsed).toMatchObject({ badgeId: null, remarks: null, issuingDepartmentId: null, issuingAuthority: null });
  });

  it("requires a reason to withdraw but not to restore", () => {
    expect(recognitionStatusSchema.safeParse({ status: "WITHDRAWN" }).success).toBe(false);
    expect(recognitionStatusSchema.safeParse({ status: "WITHDRAWN", reason: "Entered in error" }).success).toBe(true);
    expect(recognitionStatusSchema.safeParse({ status: "ACTIVE" }).success).toBe(true);
  });

  it("normalises category codes and rejects malformed ones", () => {
    expect(categorySchema.parse({ code: " sports_cultural ", name: "Sports" }).code).toBe("SPORTS_CULTURAL");
    expect(categorySchema.safeParse({ code: "1bad", name: "x" }).success).toBe(false);
    expect(badgeSchema.parse({ name: "Topper" })).toMatchObject({ isActive: true, description: null });
  });
});
