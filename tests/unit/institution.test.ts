import { describe, expect, it } from "vitest";
import { schoolSchema, sectionSchema, semesterSchema } from "@/modules/institution/schemas";
import { FILTER_DOWNSTREAM, narrowStructure, type StructureTree } from "@/modules/institution/shared";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("institution schemas", () => {
  it("uppercases and validates codes", () => {
    expect(schoolSchema.parse({ code: " sos ", name: "School of X" }).code).toBe("SOS");
    expect(schoolSchema.safeParse({ code: "a b", name: "School of X" }).success).toBe(false);
  });

  it("rejects a graduation year before the admission year", () => {
    const base = { programId: uuid(1), name: "A", admissionYear: 2030 };
    expect(sectionSchema.safeParse({ ...base, expectedGraduationYear: 2029 }).success).toBe(false);
    expect(sectionSchema.safeParse({ ...base, expectedGraduationYear: "2034" }).success).toBe(true);
    expect(sectionSchema.safeParse({ ...base, name: "" }).success).toBe(false);
  });

  it("requires exactly one of semester number or count, without a fixed upper limit of eight", () => {
    expect(semesterSchema.safeParse({ departmentId: uuid(1) }).success).toBe(false);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), number: 3, count: 2 }).success).toBe(false);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), number: 14 }).success).toBe(true);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), count: 6 }).success).toBe(true);
  });
});

describe("narrowStructure", () => {
  const program = (id: string, departmentId: string, code: string) => ({ id, departmentId, code, name: code, isActive: true });
  const section = (id: string, programId: string, departmentId: string, name: string, admissionYear: number) => ({ id, programId, departmentId, name, admissionYear, expectedGraduationYear: admissionYear + 4, status: "ACTIVE" as const, isActive: true });
  const tree: StructureTree = {
    schools: [{ id: "s1", code: "S1", name: "S1", isActive: true }, { id: "s2", code: "S2", name: "S2", isActive: true }],
    departments: [
      { id: "d1", code: "D1", name: "D1", schoolId: "s1", isActive: true },
      { id: "d2", code: "D2", name: "D2", schoolId: "s2", isActive: true },
    ],
    programs: [program("p1", "d1", "CSE"), program("p2", "d2", "MBA")],
    sections: [section("v1", "p1", "d1", "A", 2025), section("v2", "p1", "d1", "A", 2026), section("v3", "p2", "d2", "A", 2025)],
    semesters: [
      { id: "m1", departmentId: "d1", number: 1, name: "Sem 1", isActive: true },
      { id: "m2", departmentId: "d2", number: 5, name: "Sem 5", isActive: true },
    ],
  };

  it("narrows downstream options by school and department", () => {
    const n = narrowStructure(tree, { school: "s1" });
    expect(n.departments.map((d) => d.id)).toEqual(["d1"]);
    expect(n.programs.map((p) => p.id)).toEqual(["p1"]);
    expect(n.years).toEqual([2026, 2025]);
    expect(n.semesters).toEqual([1]);
  });

  it("keeps same-labelled sections of different intakes and programs distinguishable", () => {
    const labels = narrowStructure(tree, {}).sections.map((s) => s.label);
    expect(labels).toEqual(["Section A · CSE 2025", "Section A · CSE 2026", "Section A · MBA 2025"]);
    expect(new Set(labels).size).toBe(3);
  });

  it("narrows sections by program and admission year", () => {
    expect(narrowStructure(tree, { program: "p1", year: "2026" }).sections.map((s) => s.value)).toEqual(["v2"]);
    expect(narrowStructure(tree, { dept: "d2" }).sections.map((s) => s.value)).toEqual(["v3"]);
    expect(narrowStructure(tree, {}).semesters).toEqual([1, 5]);
  });

  it("clears incompatible downstream filters when an upstream one changes", () => {
    expect(FILTER_DOWNSTREAM.school).toEqual(expect.arrayContaining(["dept", "program", "year", "section", "semester"]));
    expect(FILTER_DOWNSTREAM.program).toEqual(["year", "section"]);
  });
});
