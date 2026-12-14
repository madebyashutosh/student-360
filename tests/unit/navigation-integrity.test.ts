import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { EXTRA_NAV, LEGACY_ROUTES, MODULE_BY_KEY, MODULE_DEFINITIONS } from "@/modules/access/registry";
import { MODULE_RELATIONS } from "@/modules/references/service";
import { nextVersionNumber, normalizeCode, offeringScopeKey } from "@/modules/subjects/shared";

const pageExists = (route: string) => ["src/app/(app)", "src/app"].some((root) => existsSync(join(process.cwd(), root, route, "page.tsx")));

describe("navigation integrity", () => {
  const implemented = MODULE_DEFINITIONS.filter((m) => m.implemented);

  it("has no duplicate module keys or routes", () => {
    expect(new Set(MODULE_DEFINITIONS.map((m) => m.key)).size).toBe(MODULE_DEFINITIONS.length);
    const routes = implemented.map((m) => m.route);
    expect(new Set(routes).size).toBe(routes.length);
    const extra = EXTRA_NAV.map((e) => e.route);
    expect(new Set(extra).size).toBe(extra.length);
    for (const r of extra) expect(routes).not.toContain(r);
  });

  it("points every implemented module, extra entry and legacy route at an existing page", () => {
    for (const m of implemented) expect(pageExists(m.route), m.route).toBe(true);
    for (const e of [...EXTRA_NAV, ...LEGACY_ROUTES]) expect(pageExists(e.route), e.route).toBe(true);
  });

  it("maps legacy routes and references relations to registered modules", () => {
    for (const l of LEGACY_ROUTES) expect(MODULE_BY_KEY.has(l.moduleKey), l.route).toBe(true);
    for (const [key, rel] of Object.entries(MODULE_RELATIONS)) {
      expect(MODULE_BY_KEY.has(key), key).toBe(true);
      for (const r of rel) expect(MODULE_BY_KEY.has(r), `${key} -> ${r}`).toBe(true);
    }
  });
});

describe("subject helpers", () => {
  it("normalizes codes so punctuation and case variants collide", () => {
    expect(normalizeCode("cs-101")).toBe(normalizeCode("CS 101"));
    expect(normalizeCode("CS.101")).toBe("CS101");
  });

  it("builds a distinct scope key per offering context", () => {
    const base = { departmentId: "d", semester: 3 };
    expect(offeringScopeKey(base)).toBe(offeringScopeKey({ ...base, programId: null }));
    expect(offeringScopeKey(base)).not.toBe(offeringScopeKey({ ...base, sectionId: "b" }));
    expect(offeringScopeKey(base)).not.toBe(offeringScopeKey({ ...base, academicYear: "2025-26" }));
  });

  it("never reuses a version number", () => {
    expect(nextVersionNumber([])).toBe(1);
    expect(nextVersionNumber([1, 3, 2])).toBe(4);
  });
});
