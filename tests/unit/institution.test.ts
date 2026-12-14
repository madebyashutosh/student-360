import { describe, expect, it } from "vitest";
import { batchSchema, schoolSchema, semesterSchema } from "@/modules/institution/schemas";
import { FILTER_DOWNSTREAM, narrowStructure, type StructureTree } from "@/modules/institution/shared";

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("institution schemas", () => {
  it("uppercases and validates codes", () => {
    expect(schoolSchema.parse({ code: " sos ", name: "School of X" }).code).toBe("SOS");
    expect(schoolSchema.safeParse({ code: "a b", name: "School of X" }).success).toBe(false);
  });

  it("rejects a completion year before the start year", () => {
    const base = { departmentId: uuid(1), name: "2030", admissionYear: 2030 };
    expect(batchSchema.safeParse({ ...base, startYear: 2030, expectedEndYear: 2029 }).success).toBe(false);
    expect(batchSchema.safeParse({ ...base, startYear: "", expectedEndYear: "2034" }).success).toBe(true);
  });

  it("requires exactly one of semester number or count, without a fixed upper limit of eight", () => {
    expect(semesterSchema.safeParse({ departmentId: uuid(1) }).success).toBe(false);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), number: 3, count: 2 }).success).toBe(false);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), number: 14 }).success).toBe(true);
    expect(semesterSchema.safeParse({ departmentId: uuid(1), count: 6 }).success).toBe(true);
  });
});

describe("narrowStructure", () => {
  const tree: StructureTree = {
    schools: [{ id: "s1", code: "S1", name: "S1", isActive: true }, { id: "s2", code: "S2", name: "S2", isActive: true }],
    programs: [],
    departments: [
      { id: "d1", code: "D1", name: "D1", schoolId: "s1", isActive: true },
      { id: "d2", code: "D2", name: "D2", schoolId: "s2", isActive: true },
    ],
    batches: [
      { id: "b1", departmentId: "d1", programId: null, name: "X", admissionYear: 2024, status: "ACTIVE", isActive: true },
      { id: "b2", departmentId: "d2", programId: null, name: "Y", admissionYear: 2024, status: "ACTIVE", isActive: true },
    ],
    divisions: [
      { id: "v1", batchId: "b1", name: "P", isActive: true },
      { id: "v2", batchId: "b2", name: "Q", isActive: true },
    ],
    semesters: [
      { id: "m1", departmentId: "d1", number: 1, name: "Sem 1", isActive: true },
      { id: "m2", departmentId: "d2", number: 5, name: "Sem 5", isActive: true },
    ],
  };

  it("narrows downstream options by school and department", () => {
    const n = narrowStructure(tree, { school: "s1" });
    expect(n.departments.map((d) => d.id)).toEqual(["d1"]);
    expect(n.batches).toEqual(["X"]);
    expect(n.divisions).toEqual(["P"]);
    expect(n.semesters).toEqual([1]);
  });

  it("narrows divisions by batch and lists everything with no selection", () => {
    expect(narrowStructure(tree, { dept: "d2", batch: "Y" }).divisions).toEqual(["Q"]);
    expect(narrowStructure(tree, {}).semesters).toEqual([1, 5]);
  });

  it("clears incompatible downstream filters when an upstream one changes", () => {
    expect(FILTER_DOWNSTREAM.school).toEqual(expect.arrayContaining(["dept", "batch", "division", "semester"]));
    expect(FILTER_DOWNSTREAM.batch).toEqual(["division"]);
  });
});
