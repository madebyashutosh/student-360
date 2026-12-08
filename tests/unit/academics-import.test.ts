import { describe, expect, it } from "vitest";
import { parseCsv } from "@/modules/academics/file-parse";
import { invalidRowsCsv, mappingProblems, suggestMapping, validateRows, type ValidationContext } from "@/modules/academics/import-validate";

const headers = ["Student ID", "Subject Code", "Marks", "Max Marks"];
const mapping = suggestMapping(headers);

const ctx = (over: Partial<ValidationContext> = {}): ValidationContext => ({
  defaultMaxMarks: 100,
  bands: [
    { grade: "A", minPercent: 60, gradePoints: 8, isPass: true },
    { grade: "F", minPercent: 0, gradePoints: 0, isPass: false },
  ],
  students: new Map([["s100", "u1"], ["s101", "u2"]]),
  elsewhere: new Set(["x900"]),
  subjects: new Map([["CS101", { id: "sub1" }]]),
  existing: new Map(),
  passedBefore: new Set(),
  replaceDrafts: false,
  ...over,
});

const run = (rows: string[][], c = ctx()) =>
  validateRows(headers, rows.map((r, i) => ({ n: i + 2, c: r })), mapping, c);

describe("mapping", () => {
  it("suggests columns and reports unmapped required fields", () => {
    expect(mapping).toMatchObject({ studentId: "Student ID", subjectCode: "Subject Code", marksObtained: "Marks", maxMarks: "Max Marks" });
    expect(mappingProblems(headers, {})).toHaveLength(3);
  });
});

describe("validateRows", () => {
  it("accepts valid rows and grades them from the scheme", () => {
    const { validation, accepted } = run([["S100", "cs101", "75", "100"]]);
    expect(validation.valid).toBe(1);
    expect(accepted[0]).toMatchObject({ grade: "A", gradePoints: 8, outcome: "PASS", studentId: "u1" });
  });

  it("flags bad marks, unknown students/subjects, and marks above the maximum", () => {
    const { validation } = run([
      ["S100", "CS101", "abc", "100"],
      ["S101", "CS101", "120", "100"],
      ["NOPE", "CS101", "50", "100"],
      ["X900", "CS101", "50", "100"],
      ["S101", "ZZ", "50", "100"],
    ]);
    expect(validation.invalid).toBe(3);
    expect(validation.missingStudents).toBe(2);
    expect(validation.rows[3].errors[0]).toMatch(/does not belong/);
  });

  it("detects duplicates within the file", () => {
    const { validation, accepted } = run([["S100", "CS101", "70", "100"], ["S100", "CS101", "80", "100"]]);
    expect(validation.duplicates).toBe(1);
    expect(accepted).toHaveLength(1);
  });

  it("never overwrites published results and only replaces drafts when asked", () => {
    const existing = new Map([["u1:sub1", { id: "r1", publication: "PUBLISHED" as const }], ["u2:sub1", { id: "r2", publication: "DRAFT" as const }]]);
    const rows = [["S100", "CS101", "70", "100"], ["S101", "CS101", "70", "100"]];
    const blocked = run(rows, ctx({ existing }));
    expect(blocked.validation.published).toBe(1);
    expect(blocked.validation.duplicates).toBe(1);
    const replace = run(rows, ctx({ existing, replaceDrafts: true }));
    expect(replace.validation.published).toBe(1);
    expect(replace.accepted[0].replaces).toBe("r2");
  });

  it("accepts nothing while a required column is unmapped", () => {
    const result = validateRows(headers, [{ n: 2, c: ["S100", "CS101", "70", "100"] }], {}, ctx());
    expect(result.accepted).toEqual([]);
    expect(result.validation.blocking.length).toBeGreaterThan(0);
  });
});

describe("invalidRowsCsv", () => {
  it("lists errors and neutralises spreadsheet formulas", () => {
    const { validation } = run([["=cmd", "CS101", "50", "100"]]);
    const csv = invalidRowsCsv(headers, validation.rows);
    expect(csv.split("\n")[0]).toBe("Row,Student ID,Subject Code,Marks,Max Marks,Errors");
    expect(csv).toContain("'=cmd");
    expect(csv).toContain("was not found");
  });
});

describe("parseCsv", () => {
  it("handles BOM, quotes and embedded commas", () => {
    expect(parseCsv('\uFEFFa,b\n"x, y","say ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']]);
  });
});
