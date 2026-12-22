import type { Role } from "@/modules/access/shared";

/** Semantic tone, rendered through `StatusBadge` / semantic tokens only. */
export type Tone = "success" | "warning" | "error" | "info" | "neutral";

/** Icon keys the client maps to Lucide icons (see `components/dashboard/icons.ts`). */
export type IconKey =
  | "user-plus" | "users" | "building" | "upload" | "shield-check" | "bar-chart" | "clipboard-check" | "book-open"
  | "layers" | "user" | "trophy" | "graduation-cap" | "file-text" | "calendar" | "briefcase" | "alert" | "message"
  | "file-warning" | "target" | "plus" | "list-checks" | "eye" | "award";

export interface Metric {
  key: string;
  label: string;
  /** Formatted for display. */
  value: string;
  /** Period / scope / comparison, e.g. "Last 90 days · 12 sections". */
  context?: string;
  href: string;
  tone?: Tone;
  /** Optional trend, oldest first. Only supplied when the series is meaningful. */
  spark?: number[];
}

export interface ActionItem {
  /** Unique within a dashboard; items sharing a key are merged (duplicates are dropped). */
  key: string;
  title: string;
  detail?: string;
  count: number;
  /** YYYY-MM-DD, when the work is due. */
  due?: string;
  overdue?: boolean;
  /** 1 urgent, 2 normal, 3 low. */
  priority: 1 | 2 | 3;
  href: string;
  cta: string;
}

export interface QuickAction {
  key: string;
  label: string;
  href: string;
  icon: IconKey;
}

export interface ListItem {
  id: string;
  title: string;
  subtitle?: string;
  /** Right-aligned secondary text, e.g. a time or a figure. */
  meta?: string;
  badge?: { label: string; tone: Tone };
  href?: string;
}

export interface BarRow {
  key: string;
  label: string;
  value: number;
  /** Denominator for the bar; defaults to the largest value. */
  max?: number;
  /** Text shown at the end of the row; defaults to the value. */
  display?: string;
  hint?: string;
  tone?: Tone;
  href?: string;
}

export interface TimelineEntry {
  id: string;
  title: string;
  detail?: string;
  actor?: string;
  /** ISO timestamp. */
  at: string;
  tone?: Tone;
  href?: string;
}

export interface CalendarEntry {
  /** YYYY-MM-DD */
  date: string;
  id: string;
  title: string;
  subtitle?: string;
  badge?: { label: string; tone: Tone };
  href?: string;
}

export interface TableColumn {
  key: string;
  label: string;
  align?: "left" | "right";
  sortable?: boolean;
}

export type TableCell = string | number | { text: string; tone?: Tone; sort?: number | string };

export interface TableRow {
  id: string;
  cells: Record<string, TableCell>;
  href?: string;
}

export type WidgetBody =
  | { kind: "list"; items: ListItem[]; empty: string }
  | { kind: "bars"; rows: BarRow[]; empty: string }
  | { kind: "trend"; points: { label: string; value: number | null }[]; unit: "%" | "count"; threshold?: number; empty: string }
  | { kind: "table"; columns: TableColumn[]; rows: TableRow[]; filterable?: boolean; empty: string }
  | { kind: "timeline"; items: TimelineEntry[]; empty: string }
  | { kind: "calendar"; entries: CalendarEntry[]; month: string; empty: string };

export interface Widget {
  key: string;
  title: string;
  description?: string;
  /** "View all" destination. */
  href?: string;
  /** Grid span on large screens. Default "half". */
  width?: "full" | "half" | "third";
  body: WidgetBody;
}

/** What a role loader returns; the service adds the header and merges the Action Centre. */
export interface RoleBuild {
  /** Role / scope context shown under the greeting, e.g. ["Computer Science and Engineering", "Mentor for 12 students"]. */
  context: string[];
  metrics: Metric[];
  actions: ActionItem[];
  quickActions: QuickAction[];
  widgets: Widget[];
  /** Data-quality or scope notices shown as one inline banner. */
  notices?: { tone: Tone; text: string; href?: string }[];
}

export interface DashboardData extends RoleBuild {
  role: Role;
  roleLabel: string;
  name: string;
  /** ISO timestamp the data was read. */
  generatedAt: string;
  academicPeriod: string;
}

export const emptyBuild = (): RoleBuild => ({ context: [], metrics: [], actions: [], quickActions: [], widgets: [] });
