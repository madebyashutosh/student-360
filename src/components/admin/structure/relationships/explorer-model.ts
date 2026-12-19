import type { HierarchyData, HierarchyNode } from "@/modules/institution";

/** Pure state logic of the Relationships explorer, kept apart from React so it can be tested at scale. */

export type Kind = HierarchyNode["kind"];
export const KIND_ORDER: Kind[] = ["schools", "departments", "programs", "sections"];
export const KIND_LABEL: Record<Kind, string> = { schools: "School", departments: "Department", programs: "Program", sections: "Section" };
export const PAGE_SIZE = 50;
/** Id of the pseudo-parent that groups departments without a school. */
export const NO_SCHOOL = "__no_school__";

export interface Entry {
  node: HierarchyNode;
  parent: HierarchyNode | null;
  /** Ancestors followed by the node itself. */
  path: HierarchyNode[];
  /** Position among its siblings. */
  position: number;
  text: string;
}

export interface UnitIndex {
  byId: Map<string, Entry>;
  all: Entry[];
  roots: HierarchyNode[];
  /** Departments that belong to no school. */
  loose: HierarchyNode[];
}

export function buildIndex(data: HierarchyData): UnitIndex {
  const byId = new Map<string, Entry>();
  const all: Entry[] = [];
  const walk = (node: HierarchyNode, parent: HierarchyNode | null, path: HierarchyNode[], position: number) => {
    const here = [...path, node];
    const entry: Entry = { node, parent, path: here, position, text: [node.label, node.code, node.detail].filter(Boolean).join(" ").toLowerCase() };
    byId.set(node.id, entry);
    all.push(entry);
    node.children.forEach((c, i) => walk(c, node, here, i));
  };
  data.schools.forEach((n, i) => walk(n, null, [], i));
  data.unassigned.forEach((n, i) => walk(n, null, [], i));
  return { byId, all, roots: data.schools, loose: data.unassigned };
}

export interface Filters { q: string; kind: Kind | "all"; status: "any" | "active" | "inactive" }
export const NO_FILTERS: Filters = { q: "", kind: "all", status: "any" };
export const isFiltering = (f: Filters) => f.q.trim() !== "" || f.kind !== "all" || f.status !== "any";

/** Units matching the filters anywhere in the hierarchy, best matches first. */
export function searchUnits(index: UnitIndex, f: Filters): Entry[] {
  const q = f.q.trim().toLowerCase();
  const scored: { entry: Entry; score: number }[] = [];
  for (const entry of index.all) {
    if (f.kind !== "all" && entry.node.kind !== f.kind) continue;
    if (f.status !== "any" && entry.node.isActive !== (f.status === "active")) continue;
    let score = 0;
    if (q) {
      const at = entry.text.indexOf(q);
      if (at < 0) continue;
      score = at === 0 ? 0 : 1;
    }
    scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || KIND_ORDER.indexOf(a.entry.node.kind) - KIND_ORDER.indexOf(b.entry.node.kind) || a.entry.node.label.localeCompare(b.entry.node.label))
    .map((s) => s.entry);
}

export type Row =
  | { type: "node"; key: string; node: HierarchyNode; depth: number; expandable: boolean; expanded: boolean }
  | { type: "group"; key: string; depth: number; count: number; expanded: boolean }
  | { type: "more"; key: string; parentId: string; depth: number; remaining: number };

/**
 * Visible rows of the tree: only expanded branches are walked, and each parent shows `limits[parent]`
 * children (default one page), so cost follows what is on screen rather than the size of the hierarchy.
 */
export function visibleRows(index: UnitIndex, expanded: ReadonlySet<string>, limits: ReadonlyMap<string, number>): Row[] {
  const rows: Row[] = [];
  const addChildren = (parentId: string, children: HierarchyNode[], depth: number) => {
    const limit = limits.get(parentId) ?? PAGE_SIZE;
    for (const child of children.slice(0, limit)) addNode(child, depth);
    if (children.length > limit) rows.push({ type: "more", key: `more:${parentId}`, parentId, depth, remaining: children.length - limit });
  };
  const addNode = (node: HierarchyNode, depth: number) => {
    const open = expanded.has(node.id);
    rows.push({ type: "node", key: node.id, node, depth, expandable: node.children.length > 0, expanded: open });
    if (open) addChildren(node.id, node.children, depth + 1);
  };
  addChildren("root", index.roots, 0);
  if (index.loose.length > 0) {
    const open = expanded.has(NO_SCHOOL);
    rows.push({ type: "group", key: NO_SCHOOL, depth: 0, count: index.loose.length, expanded: open });
    if (open) addChildren(NO_SCHOOL, index.loose, 1);
  }
  return rows;
}

/** What must be expanded, and how many siblings loaded, for `id` to appear in the tree. */
export function revealPlan(index: UnitIndex, id: string): { expand: string[]; limits: [string, number][] } {
  const entry = index.byId.get(id);
  if (!entry) return { expand: [], limits: [] };
  const loose = entry.path[0].kind === "departments"; // only schoolless departments sit at the top of a path
  const expand: string[] = loose ? [NO_SCHOOL] : [];
  const limits: [string, number][] = [];
  entry.path.forEach((node, i) => {
    const at = index.byId.get(node.id);
    const parentId = i === 0 ? (loose ? NO_SCHOOL : "root") : entry.path[i - 1].id;
    if (at) limits.push([parentId, Math.ceil((at.position + 1) / PAGE_SIZE) * PAGE_SIZE]);
    if (i < entry.path.length - 1) expand.push(node.id);
  });
  return { expand, limits };
}
