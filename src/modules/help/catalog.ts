import { MODULE_DEFINITIONS } from "@/modules/access/registry";
import { CATEGORY_LABELS, ROLES, ROLE_META, type Role } from "@/modules/access/shared";
import { ACADEMIC_OPERATIONS_GUIDES } from "./content/guides-academic-operations";
import { ACADEMICS_GUIDES } from "./content/guides-academics";
import { ATTENDANCE_GUIDES } from "./content/guides-attendance";
import { STRUCTURE_GUIDES } from "./content/guides-structure";
import { SUBJECT_GUIDES } from "./content/guides-subjects";
import { FAQS, GLOSSARY } from "./content/static";
import type { CategoryMeta, GuideContent, HelpCategory, SearchEntry } from "./types";

/** Who may see an article. Evaluated on the server for navigation, search and every page. */
export type VisibilityRule =
  | { kind: "all" }
  | { kind: "role"; role: Role }
  | { kind: "module"; moduleKey: string }
  | { kind: "anyModule"; moduleKeys: string[] };

export interface HelpArticle {
  id: string;
  href: string;
  title: string;
  description: string;
  category: HelpCategory;
  keywords: string[];
  rule: VisibilityRule;
}

/** The viewer's live access: roles plus the enabled modules whose VIEW permission they hold. */
export interface Viewer {
  roles: readonly Role[];
  viewableModules: ReadonlySet<string>;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: "getting-started", title: "Getting Started", description: "Sign in, find your way around and learn what is available.", icon: "Rocket", href: "/help/getting-started" },
  { id: "role-guides", title: "Role-Based Guides", description: "Responsibilities and workflows for each role.", icon: "UserCog", href: "/help/roles" },
  { id: "institutional-structure", title: "Institutional Structure", description: "Schools, departments, programs, sections and semesters.", icon: "Network", href: "/help/guides/structure-overview" },
  { id: "academic-records", title: "Academic Records", description: "Subjects, examinations, marks, results, SGPA and CGPA.", icon: "BookOpenCheck", href: "/help/guides/academics-overview" },
  { id: "attendance", title: "Attendance & Eligibility", description: "Marking, importing, thresholds, eligibility and reports.", icon: "CalendarCheck", href: "/help/guides/attendance-overview" },
  { id: "academic-operations", title: "Academic Operations", description: "Lecture plans, calendars, timetables, schedule changes, progress and health indicators.", icon: "CalendarClock", href: "/help/guides/ao-overview" },
  { id: "module-docs", title: "Module Documentation", description: "What each module does and the rules behind it.", icon: "LayoutGrid", href: "/help/modules" },
  { id: "roles-permissions", title: "Roles & Permissions", description: "How access is decided, and what you hold right now.", icon: "ShieldCheck", href: "/help/how-access-works" },
  { id: "account-security", title: "Account & Security", description: "Passwords, sessions and account status.", icon: "KeyRound", href: "/help/account-security" },
  { id: "faq", title: "FAQs & Troubleshooting", description: "Quick answers to common questions.", icon: "CircleHelp", href: "/help/faq" },
  { id: "glossary", title: "Glossary", description: "Platform terms, in plain language.", icon: "BookText", href: "/help/glossary" },
];

/** Breadcrumb trail for an article; skips a category crumb that would repeat the article title. */
export function articleBreadcrumbs(article: HelpArticle): { label: string; href?: string }[] {
  const category = CATEGORIES.find((c) => c.id === article.category);
  const repeated = category?.title.toLowerCase() === article.title.toLowerCase();
  return [
    { label: "Help", href: "/help" },
    ...(category && !repeated ? [{ label: category.title, href: category.href }] : []),
    { label: article.title },
  ];
}

export const roleSlug = (role: Role) => role.toLowerCase().replace(/_/g, "-");
export const roleFromSlug = (slug: string): Role | undefined => ROLES.find((r) => roleSlug(r) === slug);

export const STATIC_SLUGS = ["getting-started", "how-access-works", "account-security", "faq", "glossary"] as const;
export type StaticSlug = (typeof STATIC_SLUGS)[number];

const ALL: VisibilityRule = { kind: "all" };

const STATIC_ARTICLES: HelpArticle[] = [
  { id: "static:getting-started", href: "/help/getting-started", title: "Getting started", description: "Sign in, find your way around and see what is available today.", category: "getting-started", keywords: ["login", "sign in", "first time", "invitation", "welcome", "navigation"], rule: ALL },
  { id: "static:how-access-works", href: "/help/how-access-works", title: "How access works", description: "Accounts, module permissions, disabled modules and data scope explained.", category: "roles-permissions", keywords: ["permissions", "roles", "scope", "rbac", "denied", "restricted"], rule: ALL },
  { id: "page:my-access", href: "/help/my-access", title: "My access", description: "Your role, account status and what you can do in each module.", category: "roles-permissions", keywords: ["effective permissions", "my role", "my permissions", "restricted modules"], rule: ALL },
  { id: "page:roles-permissions", href: "/help/roles-permissions", title: "Roles & permissions comparison", description: "Live matrix of what every role can do in every module.", category: "roles-permissions", keywords: ["matrix", "compare roles", "permission matrix", "administration"], rule: { kind: "module", moduleKey: "module-management" } },
  { id: "static:account-security", href: "/help/account-security", title: "Account & security", description: "Passwords, sessions, account status and staying safe.", category: "account-security", keywords: ["password", "reset", "session", "deactivated", "suspended", "sign out"], rule: ALL },
  { id: "static:faq", href: "/help/faq", title: "FAQs & troubleshooting", description: "Answers to the questions people ask most.", category: "faq", keywords: ["questions", "help", "problem", "troubleshooting"], rule: ALL },
  { id: "static:glossary", href: "/help/glossary", title: "Glossary", description: "Meanings of the terms used across Student 360.", category: "glossary", keywords: ["terms", "definitions", "vocabulary"], rule: ALL },
];

const ROLE_ARTICLES: HelpArticle[] = ROLES.map((role) => ({
  id: `role:${role}`,
  href: `/help/roles/${roleSlug(role)}`,
  title: `${ROLE_META[role].label} guide`,
  description: ROLE_META[role].description,
  category: "role-guides",
  keywords: [ROLE_META[role].label, role.replace(/_/g, " ").toLowerCase(), "role", "guide", "workflow"],
  rule: { kind: "role", role },
}));

const MODULE_ARTICLES: HelpArticle[] = MODULE_DEFINITIONS.map((m) => ({
  id: `module:${m.key}`,
  href: `/help/modules/${m.key}`,
  title: m.name,
  description: m.description,
  category: "module-docs",
  keywords: [m.name, CATEGORY_LABELS[m.category], m.route, "module"],
  rule: { kind: "module", moduleKey: m.key },
}));

export const GUIDES: GuideContent[] = [...STRUCTURE_GUIDES, ...ACADEMICS_GUIDES, ...ATTENDANCE_GUIDES, ...ACADEMIC_OPERATIONS_GUIDES, ...SUBJECT_GUIDES];
export const guideId = (slug: string) => `guide:${slug}`;
export const findGuide = (slug: string) => GUIDES.find((g) => g.slug === slug);

const GUIDE_ARTICLES: HelpArticle[] = GUIDES.map((g) => ({
  id: guideId(g.slug),
  href: `/help/guides/${g.slug}`,
  title: g.title,
  description: g.description,
  category: g.category,
  keywords: g.keywords,
  rule: g.rule,
}));

const CATEGORY_INDEX = new Map(CATEGORIES.map((c, i) => [c.id, i]));

/** Every article in reading order (prev / next follows this order). */
export const ALL_ARTICLES: HelpArticle[] = [...STATIC_ARTICLES, ...ROLE_ARTICLES, ...GUIDE_ARTICLES, ...MODULE_ARTICLES].sort(
  (a, b) => (CATEGORY_INDEX.get(a.category) ?? 0) - (CATEGORY_INDEX.get(b.category) ?? 0),
);

export function isVisible(rule: VisibilityRule, viewer: Viewer): boolean {
  switch (rule.kind) {
    case "all":
      return true;
    case "role":
      // Your own role's guide, or any guide if you administer access.
      return viewer.roles.includes(rule.role) || viewer.viewableModules.has("module-management");
    case "module":
      return viewer.viewableModules.has(rule.moduleKey);
    case "anyModule":
      return rule.moduleKeys.some((k) => viewer.viewableModules.has(k));
  }
}

export function visibleArticles(viewer: Viewer): HelpArticle[] {
  return ALL_ARTICLES.filter((a) => isVisible(a.rule, viewer));
}

export function findArticle(id: string): HelpArticle | undefined {
  return ALL_ARTICLES.find((a) => a.id === id);
}

export function neighbours(articleId: string, viewer: Viewer) {
  const list = visibleArticles(viewer);
  const i = list.findIndex((a) => a.id === articleId);
  return { prev: i > 0 ? list[i - 1] : undefined, next: i >= 0 ? list[i + 1] : undefined };
}

const slugify = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const faqAnchor = (index: number) => `faq-${index + 1}`;
export const glossaryAnchor = (term: string) => `term-${slugify(term)}`;
export const headingId = slugify;

/** Search index built only from what the viewer may see; nothing else reaches the browser. */
export function buildSearchIndex(viewer: Viewer): SearchEntry[] {
  const categoryTitle = new Map(CATEGORIES.map((c) => [c.id, c.title]));
  const entries: SearchEntry[] = visibleArticles(viewer).map((a) => ({
    id: a.id,
    title: a.title,
    description: a.description,
    href: a.href,
    group: categoryTitle.get(a.category) ?? "Help",
    keywords: a.keywords,
  }));
  for (const g of GUIDES) {
    if (!isVisible(g.rule, viewer)) continue;
    for (const b of g.blocks) {
      if (b.type === "h2") entries.push({ id: `${guideId(g.slug)}#${headingId(b.text)}`, title: `${g.title}: ${b.text}`, description: g.description, href: `/help/guides/${g.slug}#${headingId(b.text)}`, group: "Sections", keywords: g.keywords });
    }
  }
  FAQS.forEach((f, i) =>
    entries.push({ id: `faq:${i}`, title: f.q, description: f.a, href: `/help/faq#${faqAnchor(i)}`, group: "FAQs", keywords: [f.a] }),
  );
  GLOSSARY.forEach((g) =>
    entries.push({ id: `term:${g.term}`, title: g.term, description: g.definition, href: `/help/glossary#${glossaryAnchor(g.term)}`, group: "Glossary", keywords: [g.definition] }),
  );
  return entries;
}
