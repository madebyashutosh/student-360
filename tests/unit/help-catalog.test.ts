import { describe, expect, it } from "vitest";
import { MODULE_DEFINITIONS } from "@/modules/access/registry";
import { ROLES } from "@/modules/access/shared";
import { buildAbsoluteUrl } from "@/lib/absolute-url";
import {
  MODULE_GUIDES,
  ROLE_GUIDES,
  ALL_ARTICLES,
  GUIDES,
  HELP_LINKS,
  headingId,
  articleBreadcrumbs,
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

  it("never repeats a breadcrumb label (duplicate React keys crashed the glossary page)", () => {
    for (const article of visibleArticles(admin)) {
      const labels = articleBreadcrumbs(article).map((c) => c.label);
      expect(new Set(labels).size, article.id).toBe(labels.length);
    }
    const glossary = visibleArticles(admin).find((a) => a.id === "static:glossary");
    expect(glossary && articleBreadcrumbs(glossary).map((c) => c.label)).toEqual(["Help", "Glossary"]);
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

describe("shareable links", () => {
  it("every article builds a clean absolute URL", () => {
    for (const article of ALL_ARTICLES) {
      const url = buildAbsoluteUrl("https://app.example.edu/", article.href);
      expect(url).toBe(`https://app.example.edu${article.href}`);
    }
  });
});

describe("structure and academics guides", () => {
  const hrefs = new Set(ALL_ARTICLES.map((a) => a.href));
  const articleIds = new Set(ALL_ARTICLES.map((a) => a.id));

  it("registers every guide once with a unique route", () => {
    expect(new Set(GUIDES.map((g) => g.slug)).size).toBe(GUIDES.length);
    for (const g of GUIDES) expect(hrefs.has(`/help/guides/${g.slug}`), g.slug).toBe(true);
    expect(new Set(ALL_ARTICLES.map((a) => a.href)).size).toBe(ALL_ARTICLES.length);
  });

  it("only relates to articles that exist and never repeats a heading", () => {
    for (const g of GUIDES) {
      for (const id of g.related) expect(articleIds.has(id), `${g.slug} -> ${id}`).toBe(true);
      const ids = g.blocks.flatMap((b) => (b.type === "h2" ? [headingId(b.text)] : []));
      expect(new Set(ids).size, g.slug).toBe(ids.length);
    }
  });

  it("gives every contextual help link a real article and section", () => {
    for (const [key, link] of Object.entries(HELP_LINKS)) {
      const [path, anchor] = link.href.split("#");
      const article = ALL_ARTICLES.find((a) => a.href === path);
      expect(article, key).toBeDefined();
      const guide = GUIDES.find((g) => `/help/guides/${g.slug}` === path);
      if (anchor && guide) expect(guide.blocks.some((b) => b.type === "h2" && headingId(b.text) === anchor), `${key} #${anchor}`).toBe(true);
    }
  });

  it("limits guides to viewers with the matching module and indexes them for search", () => {
    const guideIds = GUIDES.map((g) => `guide:${g.slug}`);
    const studentIds = visibleArticles(student).map((a) => a.id);
    for (const id of guideIds) expect(studentIds).not.toContain(id);
    const adminIds = visibleArticles(admin).map((a) => a.id);
    for (const id of guideIds) expect(adminIds).toContain(id);

    const academicsOnly: Viewer = { roles: ["FACULTY"], viewableModules: new Set(["academics"]) };
    const visible = visibleArticles(academicsOnly).map((a) => a.id);
    expect(visible).toContain("guide:academics-marks-import");
    expect(visible).not.toContain("guide:structure-programs");
    expect(visible).toContain("guide:structure-integration");

    const index = buildSearchIndex(admin);
    expect(index.some((e) => e.href === "/help/guides/academics-marks-import")).toBe(true);
    expect(index.some((e) => e.href.startsWith("/help/guides/structure-programs#"))).toBe(true);
  });

  it("shows Academic Operations guides only to viewers of that module", () => {
    const withModule: Viewer = { roles: ["FACULTY"], viewableModules: new Set(["academic-operations"]) };
    const ids = visibleArticles(withModule).map((a) => a.id);
    for (const slug of ["ao-overview", "ao-timetable", "ao-changes"]) expect(ids).toContain(`guide:${slug}`);
    for (const slug of ["ao-schedule", "ao-extra-classes", "ao-alerts", "ao-my-lectures"]) expect(ids).not.toContain(`guide:${slug}`);
    expect(visibleArticles(student).map((a) => a.id)).not.toContain("guide:ao-overview");
  });
});

