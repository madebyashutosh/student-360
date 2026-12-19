import { describe, expect, it } from "vitest";
import { buildDistribution, buildHierarchy, calendarPhase, computeHealth, summarizeAcademic } from "@/modules/institution/overview-calc";
import type { StructureTree } from "@/modules/institution/shared";

const school = (id: string, isActive = true) => ({ id, code: id.toUpperCase(), name: `School ${id}`, isActive });
const dept = (id: string, schoolId: string | null, isActive = true) => ({ id, code: id.toUpperCase(), name: `Dept ${id}`, schoolId, isActive });
const program = (id: string, departmentId: string, isActive = true) => ({ id, departmentId, code: id.toUpperCase(), name: `Program ${id}`, isActive });
const section = (id: string, programId: string, departmentId: string, isActive = true) => ({ id, programId, departmentId, name: "A", admissionYear: 2025, expectedGraduationYear: 2029, status: "ACTIVE" as const, isActive });
const semester = (id: string, departmentId: string, number: number, isActive = true) => ({ id, departmentId, number, name: `Semester ${number}`, isActive });

const tree = (parts: Partial<StructureTree>): StructureTree => ({ schools: [], departments: [], programs: [], sections: [], semesters: [], ...parts });
const health = (t: StructureTree, extra: Partial<Parameters<typeof computeHealth>[0]> = {}) =>
  computeHealth({ tree: t, students: { total: 0, placed: 0 }, academicYears: 1, calendars: [], ...extra });
const ids = (items: { id: string }[]) => items.map((i) => i.id);

describe("computeHealth", () => {
  it("reports nothing for a complete structure", () => {
    const t = tree({ schools: [school("s")], departments: [dept("d", "s")], programs: [program("p", "d")], sections: [section("x", "p", "d")], semesters: [semester("m", "d", 1)] });
    expect(health(t, { calendars: [{ departmentId: "d", semester: 1 }], students: { total: 3, placed: 3 } })).toEqual([]);
  });

  it("counts incomplete hierarchy associations", () => {
    const t = tree({
      schools: [school("s1"), school("s2")],
      departments: [dept("d1", "s1"), dept("d2", null), dept("d3", "s1", false)],
      programs: [program("p1", "d1"), program("p2", "d1")],
      sections: [section("x", "p1", "d1")],
    });
    const byId = Object.fromEntries(health(t).map((i) => [i.id, i.count]));
    expect(byId).toMatchObject({ "no-school": 1, "empty-school": 1, "no-program": 1, "no-section": 1 });
  });

  it("ignores inactive entities when looking for gaps", () => {
    const t = tree({ departments: [dept("d", null, false)], programs: [program("p", "d", false)] });
    expect(health(t)).toEqual([]);
  });

  it("flags active entries under an inactive parent and explains which", () => {
    const t = tree({
      schools: [school("s", false)],
      departments: [dept("d", "s")],
      programs: [program("p", "d")],
      sections: [section("x", "p", "d")],
    });
    const item = health(t).find((i) => i.id === "inactive-parent");
    expect(item?.count).toBe(1);
    expect(item?.explanation).toContain("1 department");
  });

  it("reports the missing academic year only when something could use one", () => {
    expect(ids(health(tree({}), { academicYears: 0 }))).not.toContain("no-year");
    const t = tree({ semesters: [semester("m", "d", 1)] });
    expect(ids(health(t, { academicYears: 0 }))).toContain("no-year");
    expect(ids(health(t, { academicYears: 1 }))).not.toContain("no-year");
  });

  it("separates semester definitions from dated calendars", () => {
    const t = tree({ semesters: [semester("m1", "d", 1), semester("m2", "d", 2), semester("m3", "d", 3, false)] });
    const item = health(t, { calendars: [{ departmentId: "d", semester: 1 }] }).find((i) => i.id === "undated-semester");
    expect(item?.count).toBe(1);
    expect(item?.severity).toBe("info");
  });

  it("counts students that are not placed in a section", () => {
    expect(health(tree({}), { students: { total: 10, placed: 7 } }).find((i) => i.id === "unplaced-students")?.count).toBe(3);
  });
});

describe("buildHierarchy", () => {
  const t = tree({
    schools: [school("s")],
    departments: [dept("d", "s"), dept("lone", null)],
    programs: [program("p", "d"), program("empty", "d")],
    sections: [section("x", "p", "d"), section("y", "p", "d", false)],
  });
  const data = buildHierarchy(t, new Map([["x", 4], ["y", 1]]));

  it("nests schools, departments, programs and sections and keeps departments without a school apart", () => {
    expect(data.schools.map((s) => s.id)).toEqual(["s"]);
    expect(data.schools[0].children[0].children.map((p) => p.id)).toEqual(["p", "empty"]);
    expect(data.unassigned.map((d) => d.id)).toEqual(["lone"]);
  });

  it("carries the fields the edit dialog needs: names, descriptions and section years", () => {
    const described = buildHierarchy(t, new Map(), new Map([["s", "Engineering faculty"]]));
    expect(described.schools[0]).toMatchObject({ name: "School s", description: "Engineering faculty" });
    expect(described.schools[0].children[0].description).toBeNull();
    const [x] = described.schools[0].children[0].children[0].children;
    expect(x).toMatchObject({ label: "Section A", name: "A", admissionYear: 2025, graduationYear: 2029 });
  });

  it("counts active descendants and students", () => {
    const [p] = data.schools[0].children[0].children;
    expect(p.counts.sections).toBe(1);
    expect(p.students).toBe(5);
    expect(data.schools[0].counts).toEqual({ departments: 1, programs: 2, sections: 1 });
    expect(data.totals.students).toBe(5);
  });

  it("flags incomplete entities on the node itself", () => {
    const issues = (id: string) => [...data.schools[0].children[0].children, ...data.unassigned].find((n) => n.id === id)?.issues;
    expect(issues("empty")).toEqual(["No active section"]);
    expect(issues("lone")).toEqual(["Not assigned to a school", "No active program"]);
    expect(data.issueCount).toBe(2);
  });
});

describe("buildDistribution", () => {
  it("counts only active programs and sections per active department", () => {
    const t = tree({
      departments: [dept("a", null), dept("b", null, false)],
      programs: [program("p1", "a"), program("p2", "a", false)],
      sections: [section("x", "p1", "a"), section("y", "p1", "a", false)],
    });
    expect(buildDistribution(t, new Map([["a", 12]]))).toEqual([{ id: "a", code: "A", name: "Dept a", programs: 1, sections: 1, students: 12 }]);
  });
});

describe("calendar phases", () => {
  const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
  const cal = (start: string, end: string, status: "DRAFT" | "ACTIVE" | "LOCKED" = "ACTIVE") => ({ startDate: day(start), endDate: day(end), status });

  it("classifies by dates, inclusive of the boundary days, and treats drafts separately", () => {
    const today = day("2026-08-01");
    expect(calendarPhase(cal("2026-08-01", "2026-12-01"), today)).toBe("active");
    expect(calendarPhase(cal("2026-07-01", "2026-08-01"), today)).toBe("active");
    expect(calendarPhase(cal("2026-08-02", "2026-12-01"), today)).toBe("upcoming");
    expect(calendarPhase(cal("2026-01-01", "2026-07-31", "LOCKED"), today)).toBe("completed");
    expect(calendarPhase(cal("2026-07-01", "2026-12-01", "DRAFT"), today)).toBe("draft");
  });

  it("summarises definitions against dated calendars", () => {
    const t = tree({ semesters: [semester("m1", "d", 1), semester("m2", "d", 2)] });
    const summary = summarizeAcademic(t, [{ departmentId: "d", semester: 1, ...cal("2026-01-01", "2026-06-01") }], day("2026-08-01"));
    expect(summary.calendars).toMatchObject({ total: 1, completed: 1, active: 0 });
    expect(summary.definitionsWithoutCalendar).toBe(1);
    expect(summary.semesterDefinitions).toEqual({ active: 2, total: 2 });
  });
});
