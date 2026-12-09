/** Client-safe types for the Help Center (no server imports). */

/** A screenshot slot. Omit `src` until an image exists; `alt` describes what the screenshot will show. */
export interface ScreenshotSpec {
  /** Short context label, e.g. the screen name. */
  title?: string;
  caption: string;
  alt: string;
  /** Path under `public/` (e.g. `/help/screenshots/add-user.png`) or an https URL. */
  src?: string;
}

export type Block =
  | { type: "h2"; text: string }
  | { type: "p"; text: string }
  | { type: "list"; items: string[] }
  | { type: "steps"; items: string[] }
  | { type: "callout"; variant: "info" | "success" | "warning" | "destructive"; title?: string; text: string }
  | { type: "route"; route: string; label?: string }
  | ({ type: "screenshot" } & ScreenshotSpec)
  | { type: "faq"; items: FaqItem[] }
  | { type: "glossary"; items: GlossaryItem[] }
  | { type: "troubleshooting"; items: { problem: string; fix: string }[] };

export interface FaqItem {
  q: string;
  a: string;
}

export interface GlossaryItem {
  term: string;
  definition: string;
}

export type HelpCategory =
  | "getting-started"
  | "role-guides"
  | "module-docs"
  | "institutional-structure"
  | "academic-records"
  | "attendance"
  | "academic-operations"
  | "roles-permissions"
  | "account-security"
  | "faq"
  | "glossary";

export interface CategoryMeta {
  id: HelpCategory;
  title: string;
  description: string;
  icon: string;
  href: string;
}

export interface SearchEntry {
  id: string;
  title: string;
  description: string;
  href: string;
  group: string;
  keywords: string[];
}

/** A workflow in a role guide. Modules without pages yet describe intent only, never steps. */
export interface Workflow {
  title: string;
  moduleKey?: string;
  steps?: string[];
  planned?: string;
  screenshot?: ScreenshotSpec;
}

export interface RoleGuideContent {
  overview: string;
  responsibilities: string[];
  /** Notes on scope and restricted data beyond what the live permission tables show. */
  restrictions: string[];
  workflows: Workflow[];
  faqs: FaqItem[];
  troubleshooting: { problem: string; fix: string }[];
}

export interface ModuleGuideContent {
  summary: string;
  audience: string;
  /** Sensitive modules get a reminder that access is audited and scoped. */
  sensitive?: boolean;
  rules: string[];
  /** Real, step-by-step usage. Only for modules that have pages. */
  usage?: { title: string; steps: string[]; screenshot?: ScreenshotSpec }[];
  errors: { problem: string; fix: string }[];
  /** Article ids, e.g. "role:ADMINISTRATOR" or "static:faq". */
  related: string[];
}

/** A task-oriented guide rendered from blocks at /help/guides/<slug>. */
export interface GuideContent {
  slug: string;
  category: Extract<HelpCategory, "institutional-structure" | "academic-records" | "attendance" | "academic-operations">;
  title: string;
  description: string;
  keywords: string[];
  rule:
    | { kind: "module"; moduleKey: string }
    | { kind: "anyModule"; moduleKeys: string[] };
  /** Article ids shown under "Related guides". */
  related: string[];
  blocks: Block[];
}
