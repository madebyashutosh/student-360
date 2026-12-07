import { describe, expect, it } from "vitest";
import { MODULE_DEFINITIONS } from "@/modules/access/registry";
import { ROLES } from "@/modules/access/shared";
import {
  MODULE_GUIDES,
  ROLE_GUIDES,
  buildSearchIndex,
  roleFromSlug,
  roleSlug,
  scopesFor,
  visibleArticles,
  type Viewer,
} from "@/modules/help";

const student: Viewer = { roles: ["STUDENT"], viewableModules: new Set(["dashboard"]) };
const admin: Viewer = {
  roles: ["ADMINISTRATOR"],
  viewableModules: new Set(MODULE_DEFINITIONS.map((m) => m.key)),
};

describe("help catalog", () => {
  it("has a guide for every role and module in the registries", () => {
    for (const role of ROLES) expect(ROLE_GUIDES[role]).toBeDefined();
    for (const m of MODULE_DEFINITIONS) expect(MODULE_GUIDES[m.key]).toBeDefined();
  });

  it("round-trips role slugs", () => {
    for (const role of ROLES) expect(roleFromSlug(roleSlug(role))).toBe(role);
    expect(roleFromSlug("nope")).toBeUndefined();
  });

  it("hides administrative and other-role documentation from a student", () => {
    const ids = visibleArticles(student).map((a) => a.id);
    expect(ids).toContain("role:STUDENT");
    expect(ids).toContain("module:dashboard");
    for (const hidden of ["role:ADMINISTRATOR", "role:MENTOR", "page:roles-permissions", "module:user-management", "module:audit-logs", "module:module-management"]) {
      expect(ids).not.toContain(hidden);
    }
  });

  it("shows everything to an administrator", () => {
    const ids = visibleArticles(admin).map((a) => a.id);
    expect(ids).toEqual(expect.arrayContaining(["page:roles-permissions", ...ROLES.map((r) => `role:${r}`)]));
  });

  it("does not leak restricted articles through the search index", () => {
    const text = JSON.stringify(buildSearchIndex(student)).toLowerCase();
    expect(text).not.toContain("module:audit-logs");
    expect(text).not.toContain("module:user-management");
    expect(text).not.toContain("/help/roles-permissions");
    expect(text).not.toContain("/help/roles/administrator");
  });

  it("reads record scope from the role grants", () => {
    expect(scopesFor(["ADMINISTRATOR"], "dashboard")).toBeDefined();
  });
});
