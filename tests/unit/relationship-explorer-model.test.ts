import { describe, expect, it } from "vitest";
import { NO_FILTERS, NO_SCHOOL, PAGE_SIZE, buildIndex, revealPlan, searchUnits, visibleRows } from "@/components/admin/structure/relationships/explorer-model";
import { buildHierarchy } from "@/modules/institution/overview-calc";
import type { StructureTree } from "@/modules/institution/shared";

function makeTree(schools: number, depts: number, programs: number, sections: number): StructureTree {
  const t: StructureTree = { schools: [], departments: [], programs: [], sections: [], semesters: [] };
  for (let s = 0; s < schools; s++) {
    t.schools.push({ id: `s${s}`, code: `S${s}`, name: `School ${s}`, isActive: true });
    for (let d = 0; d < depts; d++) {
      const did = `d${s}-${d}`;
      t.departments.push({ id: did, code: `D${s}${d}`, name: `Department ${s}-${d}`, schoolId: `s${s}`, isActive: true });
      for (let p = 0; p < programs; p++) {
        const pid = `p${s}-${d}-${p}`;
        t.programs.push({ id: pid, departmentId: did, code: `P${s}${d}${p}`, name: `Program ${s}-${d}-${p}`, isActive: true });
        for (let c = 0; c < sections; c++) t.sections.push({ id: `c${s}-${d}-${p}-${c}`, programId: pid, departmentId: did, name: `S${c}`, admissionYear: 2000 + (c % 25), expectedGraduationYear: null, status: "ACTIVE", isActive: c % 7 !== 0 });
      }
    }
  }
  return t;
}

describe("relationship explorer model", () => {
  const small = buildHierarchy({ ...makeTree(2, 2, 1, 2), departments: [...makeTree(2, 2, 1, 2).departments, { id: "lone", code: "LN", name: "Lone", schoolId: null, isActive: true }] }, new Map());
  const index = buildIndex(small);

  it("shows only the top level until a branch is expanded", () => {
    const collapsed = visibleRows(index, new Set(), new Map());
    expect(collapsed.map((r) => r.key)).toEqual(["s0", "s1", NO_SCHOOL]);
    const open = visibleRows(index, new Set(["s0"]), new Map());
    expect(open.map((r) => r.key)).toEqual(["s0", "d0-0", "d0-1", "s1", NO_SCHOOL]);
  });

  it("pages the children of a large parent", () => {
    const big = buildIndex(buildHierarchy(makeTree(1, 1, 1, 120), new Map()));
    const rows = visibleRows(big, new Set(["s0", "d0-0", "p0-0-0"]), new Map());
    expect(rows.filter((r) => r.type === "node" && r.node.kind === "sections")).toHaveLength(PAGE_SIZE);
    expect(rows.at(-1)).toMatchObject({ type: "more", remaining: 70 });
    const more = visibleRows(big, new Set(["s0", "d0-0", "p0-0-0"]), new Map([["p0-0-0", 100]]));
    expect(more.at(-1)).toMatchObject({ type: "more", remaining: 20 });
  });

  it("finds units inside collapsed branches and reports where they sit", () => {
    const hits = searchUnits(index, { ...NO_FILTERS, q: "program 1-1" });
    expect(hits.map((h) => h.node.id)).toEqual(["p1-1-0"]);
    expect(hits[0].path.map((p) => p.label)).toEqual(["School 1", "Department 1-1", "Program 1-1-0"]);
  });

  it("filters by type and status together with the text", () => {
    expect(searchUnits(index, { q: "", kind: "departments", status: "any" })).toHaveLength(5);
    expect(searchUnits(index, { q: "department", kind: "schools", status: "any" })).toHaveLength(0);
  });

  it("plans the expansion needed to reveal a deep unit, including later pages", () => {
    const big = buildIndex(buildHierarchy(makeTree(1, 1, 1, 120), new Map()));
    const plan = revealPlan(big, "c0-0-0-110");
    expect(plan.expand).toEqual(["s0", "d0-0", "p0-0-0"]);
    const position = big.byId.get("c0-0-0-110")?.position ?? -1;
    expect(position).toBeGreaterThanOrEqual(50);
    expect(plan.limits).toContainEqual(["p0-0-0", Math.ceil((position + 1) / PAGE_SIZE) * PAGE_SIZE]);
    const loose = revealPlan(index, "lone");
    expect(loose.expand).toEqual([NO_SCHOOL]);
  });

  it("stays fast on a hierarchy with thousands of units", () => {
    // 4 schools x 25 departments x 8 programs x 20 sections = 16,500 units
    const hierarchy = buildHierarchy(makeTree(4, 25, 8, 20), new Map());
    const t0 = performance.now();
    const big = buildIndex(hierarchy);
    const built = performance.now() - t0;
    expect(big.all).toHaveLength(4 + 100 + 800 + 16000);
    const t1 = performance.now();
    const rows = visibleRows(big, new Set(big.roots.map((r) => r.id)), new Map());
    const hits = searchUnits(big, { ...NO_FILTERS, q: "s19" });
    const queried = performance.now() - t1;
    expect(rows.length).toBeLessThan(200);
    expect(hits.length).toBeGreaterThan(0);
    expect(built).toBeLessThan(1500);
    expect(queried).toBeLessThan(500);
  });
});
