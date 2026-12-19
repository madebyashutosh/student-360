"use client";

import { AlertTriangle, ChevronRight, Network, Pencil, Plus, Power, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DeleteImpactDialog } from "@/components/shared/delete-impact-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { SearchInput } from "@/components/shared/search-input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { apiRequest } from "@/lib/api/client";
import { cn } from "@/lib/utils";
import type { HierarchyData, HierarchyNode, StructureTree } from "@/modules/institution";
import { DELETION_TYPE, EntityDialog, KIND_META, capital, errorOf, type EditRow } from "../structure-manager";
import { KIND_LABEL, KIND_ORDER, NO_FILTERS, NO_SCHOOL, PAGE_SIZE, buildIndex, isFiltering, revealPlan, searchUnits, visibleRows, type Entry, type Filters, type Kind } from "./explorer-model";

export interface ExplorerCan { create: boolean; edit: boolean; manage: boolean }

const CHILD_KIND: Partial<Record<Kind, Kind>> = { schools: "departments", departments: "programs", programs: "sections" };
const LINK = "text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const COLUMNS = "grid grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_6.5rem_5.5rem_5.5rem]";
const INDENT = 20;

function useIsDesktop() {
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia("(min-width: 1024px)");
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    () => window.matchMedia("(min-width: 1024px)").matches,
    () => true,
  );
}

const childCount = (n: HierarchyNode) => (n.kind === "sections" ? "—" : n.children.length.toLocaleString());

interface RowProps {
  node: HierarchyNode;
  depth: number;
  expandable: boolean;
  expanded: boolean;
  selected: boolean;
  focusable: boolean;
  /** Search mode shows where the unit sits instead of indenting it. */
  path?: string;
  onSelect: () => void;
  onToggle: () => void;
  onFocus: () => void;
  onReveal?: () => void;
}

function UnitRow({ node, depth, expandable, expanded, selected, focusable, path, onSelect, onToggle, onFocus, onReveal }: RowProps) {
  return (
    <div
      role="row"
      data-rowkey={node.id}
      aria-level={depth + 1}
      aria-expanded={expandable ? expanded : undefined}
      aria-selected={selected}
      tabIndex={focusable ? 0 : -1}
      onClick={onSelect}
      onFocus={onFocus}
      className={cn(COLUMNS, "cursor-pointer items-center gap-x-3 border-b px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring", path ? "min-h-11 py-1" : "h-9", selected ? "bg-muted" : "hover:bg-muted/50")}
    >
      <div role="gridcell" className="flex min-w-0 items-center gap-1" style={path ? undefined : { paddingLeft: depth * INDENT }}>
        {!path && (expandable ? (
          <button type="button" tabIndex={-1} aria-label={`${expanded ? "Collapse" : "Expand"} ${node.label}`} onClick={(e) => { e.stopPropagation(); onToggle(); }} className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted-foreground/10 hover:text-foreground">
            <ChevronRight className={cn("size-4", expanded && "rotate-90")} aria-hidden />
          </button>
        ) : <span aria-hidden className="size-6 shrink-0" />)}
        <div className="min-w-0">
          <div className="flex min-w-0 items-baseline gap-2">
            <span className={cn("truncate font-medium", !node.isActive && "text-muted-foreground")} title={node.label}>{node.label}</span>
            {node.code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{node.code}</span>}
            {!node.isActive && <span className="shrink-0 text-xs text-muted-foreground">Inactive</span>}
            {node.issues.length > 0 && <AlertTriangle className="size-3.5 shrink-0 self-center text-warning" aria-label={`Needs attention: ${node.issues.join(", ")}`} />}
          </div>
          {path && <p className="truncate text-xs text-muted-foreground" title={path}>{path}</p>}
        </div>
      </div>
      <div role="gridcell" className="hidden text-muted-foreground md:block">{KIND_LABEL[node.kind]}</div>
      <div role="gridcell" className="hidden text-right tabular-nums text-muted-foreground md:block">{childCount(node)}</div>
      <div role="gridcell" className="hidden text-right tabular-nums text-muted-foreground md:block">{(node.students ?? 0).toLocaleString()}</div>
      {onReveal && (
        <div role="gridcell" className="col-span-full -mt-0.5 pb-1 md:hidden">
          <button type="button" tabIndex={-1} onClick={(e) => { e.stopPropagation(); onReveal(); }} className={cn("text-xs", LINK)}>Show in hierarchy</button>
        </div>
      )}
    </div>
  );
}

function Header() {
  return (
    <div role="row" className={cn(COLUMNS, "sticky top-0 z-10 h-8 items-center gap-x-3 border-b bg-muted/60 px-2 text-xs font-medium text-muted-foreground backdrop-blur")}>
      <div role="columnheader" className="pl-1">Name</div>
      <div role="columnheader" className="hidden md:block">Type</div>
      <div role="columnheader" className="hidden text-right md:block">Children</div>
      <div role="columnheader" className="hidden text-right md:block">Students</div>
    </div>
  );
}

function Crumbs({ entry, onSelect }: { entry: Entry; onSelect: (id: string) => void }) {
  return (
    <nav aria-label="Location in the institution">
      <ol className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
        <li>Institution</li>
        {entry.path.map((p, i) => (
          <li key={p.id} className="flex items-center gap-1">
            <ChevronRight className="size-3" aria-hidden />
            {i === entry.path.length - 1 ? <span aria-current="page" className="max-w-48 truncate font-medium text-foreground">{p.label}</span> : (
              <button type="button" onClick={() => onSelect(p.id)} className="max-w-40 truncate rounded-sm outline-none hover:text-foreground hover:underline focus-visible:ring-2 focus-visible:ring-ring">{p.label}</button>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-right">{children}</dd>
    </div>
  );
}

interface DetailsProps {
  entry: Entry;
  can: ExplorerCan;
  searching: boolean;
  onSelect: (id: string) => void;
  onReveal: (id: string) => void;
  onAdd: () => void;
  onEdit: () => void;
  onToggleActive: () => void;
  onDelete: () => void;
}

const CHILD_PREVIEW = 8;

function UnitDetails({ entry, can, searching, onSelect, onReveal, onAdd, onEdit, onToggleActive, onDelete }: DetailsProps) {
  const { node, parent } = entry;
  const child = CHILD_KIND[node.kind];
  const archive = node.kind === "sections";
  return (
    <div className="space-y-4">
      <Crumbs entry={entry} onSelect={onSelect} />
      <div>
        <h3 className="break-words text-base font-semibold leading-tight">{node.label}</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {KIND_LABEL[node.kind]}{node.code && <> · <span className="font-mono">{node.code}</span></>} · {node.isActive ? "Active" : archive ? "Archived" : "Inactive"}
        </p>
      </div>
      {node.description && <p className="text-sm text-muted-foreground">{node.description}</p>}
      <dl className="divide-y border-y">
        <Detail label="Parent">
          {parent ? <button type="button" onClick={() => onSelect(parent.id)} className={cn("max-w-full truncate", LINK)}>{parent.label}</button> : <span className="text-muted-foreground">{node.kind === "schools" ? "Institution" : "None (no school)"}</span>}
        </Detail>
        {node.kind !== "sections" && <Detail label="Children"><span className="tabular-nums">{node.children.length.toLocaleString()}</span></Detail>}
        {node.kind === "sections" && <Detail label="Admission year"><span className="tabular-nums">{node.admissionYear}</span></Detail>}
        {node.kind === "sections" && <Detail label="Graduation year"><span className="tabular-nums">{node.graduationYear ?? "—"}</span></Detail>}
        <Detail label="Students"><span className="tabular-nums">{(node.students ?? 0).toLocaleString()}</span></Detail>
      </dl>
      {node.children.length > 0 && (
        <section aria-label="Children">
          <h4 className="mb-1 text-xs font-medium text-muted-foreground">{plural(node.children.length, KIND_LABEL[node.children[0].kind].toLowerCase())}</h4>
          <ul className="divide-y rounded-md border text-sm">
            {node.children.slice(0, CHILD_PREVIEW).map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onSelect(c.id)} className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                  <span className={cn("truncate", !c.isActive && "text-muted-foreground")}>{c.label}</span>
                  {c.code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{c.code}</span>}
                </button>
              </li>
            ))}
          </ul>
          {node.children.length > CHILD_PREVIEW && <p className="mt-1 text-xs text-muted-foreground">and {(node.children.length - CHILD_PREVIEW).toLocaleString()} more. Expand it in the hierarchy to see all.</p>}
        </section>
      )}
      {node.issues.length > 0 && (
        <ul className="space-y-1 text-xs text-warning">
          {node.issues.map((i) => <li key={i} className="flex items-start gap-1.5"><AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />{i}</li>)}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {can.create && child && <Button size="sm" onClick={onAdd}><Plus /> Add {KIND_LABEL[child].toLowerCase()}</Button>}
        {can.edit && <Button size="sm" variant="outline" onClick={onEdit}><Pencil /> Edit</Button>}
        {can.edit && <Button size="sm" variant="outline" onClick={onToggleActive}><Power /> {node.isActive ? (archive ? "Archive" : "Deactivate") : (archive ? "Restore" : "Activate")}</Button>}
        {can.manage && <Button size="sm" variant="outline" className="text-destructive hover:text-destructive" onClick={onDelete}><Trash2 /> Delete</Button>}
      </div>
      <div className="flex flex-wrap gap-4 text-xs">
        {searching && <button type="button" onClick={() => onReveal(node.id)} className={LINK}>Show in hierarchy</button>}
        <Link href={`/admin/structure?tab=references&kind=${node.kind}&id=${node.id}`} className={LINK}>References</Link>
        <Link href={`/admin/structure?tab=hierarchy&kind=${node.kind}`} className={LINK}>All {KIND_LABEL[node.kind].toLowerCase()}s</Link>
      </div>
    </div>
  );
}

type DialogState = { kind: keyof typeof KIND_META; row: EditRow | null; defaults?: Record<string, string> } | null;

export function RelationshipExplorer({ data, tree, can }: { data: HierarchyData; tree: StructureTree; can: ExplorerCan }) {
  const router = useRouter();
  const desktop = useIsDesktop();
  const index = useMemo(() => buildIndex(data), [data]);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [limits, setLimits] = useState<Map<string, number>>(new Map());
  const [resultLimit, setResultLimit] = useState(PAGE_SIZE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const scrollTo = useRef<string | null>(null);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toggling, setToggling] = useState<HierarchyNode | null>(null);
  const [deleting, setDeleting] = useState<HierarchyNode | null>(null);
  const [pending, setPending] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);

  const searching = isFiltering(filters);
  const results = useMemo(() => (searching ? searchUnits(index, filters) : []), [index, filters, searching]);
  const rows = useMemo(() => (searching ? [] : visibleRows(index, expanded, limits)), [index, expanded, limits, searching]);
  const selected = selectedId ? index.byId.get(selectedId) ?? null : null;
  const empty = index.all.length === 0;

  useEffect(() => {
    const key = scrollTo.current;
    if (!key) return;
    scrollTo.current = null;
    gridRef.current?.querySelector(`[data-rowkey="${CSS.escape(key)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [rows]);

  const setFilter = (patch: Partial<Filters>) => { setFilters((f) => ({ ...f, ...patch })); setResultLimit(PAGE_SIZE); };
  const select = (id: string) => { setSelectedId(id); setSheetOpen(true); };
  const toggle = (id: string) => setExpanded((s) => { const next = new Set(s); if (!next.delete(id)) next.add(id); return next; });
  const reveal = (id: string) => {
    const plan = revealPlan(index, id);
    setFilters(NO_FILTERS);
    setExpanded((s) => new Set([...s, ...plan.expand]));
    setLimits((m) => { const next = new Map(m); for (const [k, v] of plan.limits) next.set(k, Math.max(next.get(k) ?? PAGE_SIZE, v)); return next; });
    setSelectedId(id);
    scrollTo.current = id;
  };

  const onGridKeyDown = (e: React.KeyboardEvent) => {
    const row = (e.target as HTMLElement).closest<HTMLElement>("[data-rowkey]");
    if (!row || e.target !== row) return;
    const all = Array.from(gridRef.current?.querySelectorAll<HTMLElement>("[data-rowkey]") ?? []);
    const at = all.indexOf(row);
    const key = row.dataset.rowkey ?? "";
    const move = (to: HTMLElement | undefined) => { if (to) { e.preventDefault(); to.focus(); } };
    switch (e.key) {
      case "ArrowDown": move(all[at + 1]); break;
      case "ArrowUp": move(all[at - 1]); break;
      case "Home": move(all[0]); break;
      case "End": move(all[all.length - 1]); break;
      case "ArrowRight": if (!searching && index.byId.get(key)?.node.children.length && !expanded.has(key)) { e.preventDefault(); toggle(key); } break;
      case "ArrowLeft":
        if (searching) break;
        if (expanded.has(key)) { e.preventDefault(); toggle(key); }
        else { const parent = index.byId.get(key)?.parent; if (parent) move(all.find((r) => r.dataset.rowkey === parent.id)); }
        break;
      case "Enter":
      case " ": e.preventDefault(); select(key); break;
    }
  };

  const refresh = () => router.refresh();
  const editRow = (e: Entry): EditRow => ({
    id: e.node.id,
    code: e.node.code,
    name: e.node.name,
    description: e.node.description,
    schoolId: e.node.kind === "departments" ? (e.parent?.kind === "schools" ? e.parent.id : null) : undefined,
    departmentId: e.node.kind === "programs" ? e.parent?.id : undefined,
    programId: e.node.kind === "sections" ? e.parent?.id : undefined,
    admissionYear: e.node.admissionYear,
    expectedGraduationYear: e.node.graduationYear,
  });
  const addDefaults = (node: HierarchyNode): Record<string, string> =>
    node.kind === "schools" ? { schoolId: node.id } : node.kind === "departments" ? { departmentId: node.id } : { programId: node.id };

  const closeSheet = () => setSheetOpen(false);
  const details = selected && (
    <UnitDetails
      entry={selected}
      can={can}
      searching={searching}
      onSelect={(id) => { if (searching) setSelectedId(id); else reveal(id); }}
      onReveal={reveal}
      onAdd={() => { closeSheet(); const kind = CHILD_KIND[selected.node.kind]; if (kind) setDialog({ kind, row: null, defaults: addDefaults(selected.node) }); }}
      onEdit={() => { closeSheet(); setDialog({ kind: selected.node.kind, row: editRow(selected) }); }}
      onToggleActive={() => { closeSheet(); setToggling(selected.node); }}
      onDelete={() => { closeSheet(); setDeleting(selected.node); }}
    />
  );

  const confirmToggle = async () => {
    if (!toggling) return;
    setPending(true);
    try {
      await apiRequest(`/api/v1/admin/structure/${toggling.kind}/${toggling.id}/active`, "PUT", { isActive: !toggling.isActive });
      const archive = toggling.kind === "sections";
      toast.success(toggling.isActive ? (archive ? "Archived" : "Deactivated") : (archive ? "Restored" : "Activated"));
      refresh();
    } catch (e) {
      toast.error(errorOf(e, "The change could not be saved."));
    } finally {
      setToggling(null);
      setPending(false);
    }
  };
  const archiveWord = toggling?.kind === "sections";
  const toggleName = toggling ? `"${toggling.name}"` : "";
  const firstKey = searching ? results[0]?.node.id : rows.find((r) => r.type === "node")?.key;
  const focusable = (key: string) => (focusKey && (searching ? results.some((r) => r.node.id === focusKey) : rows.some((r) => r.key === focusKey)) ? focusKey === key : firstKey === key);
  const shown = results.slice(0, resultLimit);

  return (
    <section aria-label="Relationships" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput className="w-full sm:w-72" aria-label="Search organizational units" placeholder="Search by name, code or year" value={filters.q} onValueChange={(q) => setFilter({ q })} />
        <Select value={filters.kind} onValueChange={(v) => setFilter({ kind: v as Filters["kind"] })}>
          <SelectTrigger className="w-36" aria-label="Filter by type"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {KIND_ORDER.map((k) => <SelectItem key={k} value={k}>{KIND_LABEL[k]}s</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={filters.status} onValueChange={(v) => setFilter({ status: v as Filters["status"] })}>
          <SelectTrigger className="w-36" aria-label="Filter by status"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="any">Any status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
        {searching && <Button size="sm" variant="ghost" onClick={() => setFilters(NO_FILTERS)}>Clear</Button>}
        <div className="ml-auto flex items-center gap-2">
          {!searching && expanded.size > 0 && <Button size="sm" variant="ghost" onClick={() => { setExpanded(new Set()); setLimits(new Map()); }}>Collapse all</Button>}
          {can.create && <Button size="sm" onClick={() => setDialog({ kind: "schools", row: null })}><Plus /> New school</Button>}
        </div>
      </div>

      {empty ? (
        <div className="rounded-lg border bg-card p-4">
          <EmptyState icon={Network} title="No structure yet" description="Start with a school, then add its departments, programs and sections." action={can.create ? <Button onClick={() => setDialog({ kind: "schools", row: null })}><Plus /> Add school</Button> : undefined} />
        </div>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 overflow-hidden rounded-lg border bg-card">
            {searching && <p className="border-b px-3 py-2 text-xs text-muted-foreground" aria-live="polite">{results.length === 0 ? "No units match." : `${plural(results.length, "unit")} found${results.length > shown.length ? `, showing ${shown.length}` : ""}.`}</p>}
            <div ref={gridRef} role="treegrid" aria-label="Organizational units" aria-multiselectable={false} onKeyDown={onGridKeyDown} className="max-h-[calc(100vh-17rem)] min-h-48 overflow-y-auto">
              <Header />
              {searching ? (
                results.length === 0 ? (
                  <div className="p-4"><EmptyState icon={Network} title="No matching unit" description="Try another name or code, or clear the filters." action={<Button variant="outline" size="sm" onClick={() => setFilters(NO_FILTERS)}>Clear filters</Button>} /></div>
                ) : (
                  <>
                    {shown.map((e) => (
                      <UnitRow key={e.node.id} node={e.node} depth={0} expandable={false} expanded={false} selected={selectedId === e.node.id} focusable={focusable(e.node.id)} path={e.path.slice(0, -1).map((p) => p.label).join(" › ") || "Top level"} onSelect={() => select(e.node.id)} onToggle={() => {}} onFocus={() => setFocusKey(e.node.id)} onReveal={() => reveal(e.node.id)} />
                    ))}
                    {results.length > shown.length && (
                      <div className="p-2 text-center"><Button size="sm" variant="ghost" onClick={() => setResultLimit((n) => n + PAGE_SIZE)}>Show {Math.min(PAGE_SIZE, results.length - shown.length)} more</Button></div>
                    )}
                  </>
                )
              ) : (
                rows.map((r) => {
                  if (r.type === "node") {
                    return <UnitRow key={r.key} node={r.node} depth={r.depth} expandable={r.expandable} expanded={r.expanded} selected={selectedId === r.key} focusable={focusable(r.key)} onSelect={() => select(r.key)} onToggle={() => toggle(r.key)} onFocus={() => setFocusKey(r.key)} />;
                  }
                  if (r.type === "group") {
                    return (
                      <div key={r.key} role="row" aria-level={1} aria-expanded={r.expanded} className="flex h-9 items-center gap-1 border-b px-2 text-sm">
                        <button type="button" aria-label={`${r.expanded ? "Collapse" : "Expand"} departments without a school`} onClick={() => toggle(NO_SCHOOL)} className="flex size-6 items-center justify-center rounded-sm text-muted-foreground hover:bg-muted-foreground/10">
                          <ChevronRight className={cn("size-4", r.expanded && "rotate-90")} aria-hidden />
                        </button>
                        <span className="flex items-center gap-1.5 font-medium text-warning"><AlertTriangle className="size-3.5" aria-hidden />No school</span>
                        <span className="text-xs text-muted-foreground">{plural(r.count, "department")}</span>
                      </div>
                    );
                  }
                  return (
                    <div key={r.key} role="row" className="border-b px-2 py-1" style={{ paddingLeft: r.depth * INDENT + 32 }}>
                      <button type="button" onClick={() => setLimits((m) => new Map(m).set(r.parentId, (m.get(r.parentId) ?? PAGE_SIZE) + PAGE_SIZE))} className={cn("text-xs", LINK)}>
                        Show {Math.min(PAGE_SIZE, r.remaining)} more ({r.remaining.toLocaleString()} remaining)
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {desktop && (
            <aside aria-label="Selected unit" className="sticky top-4 hidden rounded-lg border bg-card p-4 lg:block">
              {details ?? <p className="py-6 text-center text-sm text-muted-foreground">Select a unit to see its details and relationships.</p>}
            </aside>
          )}
        </div>
      )}

      {!desktop && (
        <Sheet open={sheetOpen && !!selected} onOpenChange={setSheetOpen}>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto p-4">
            <SheetTitle className="sr-only">{selected?.node.label ?? "Unit"}</SheetTitle>
            <SheetDescription className="sr-only">Details and relationships of the selected unit.</SheetDescription>
            {details}
          </SheetContent>
        </Sheet>
      )}

      {dialog && <EntityDialog kind={dialog.kind} tree={tree} state={{ open: true, row: dialog.row }} defaults={dialog.defaults} onClose={() => setDialog(null)} onSaved={refresh} />}

      <ConfirmDialog
        open={!!toggling}
        onOpenChange={(o) => !o && setToggling(null)}
        pending={pending}
        destructive={toggling?.isActive}
        title={toggling?.isActive ? `${archiveWord ? "Archive" : "Deactivate"} ${toggling ? KIND_LABEL[toggling.kind].toLowerCase() : ""}?` : `${archiveWord ? "Restore" : "Activate"} ${toggling ? KIND_LABEL[toggling.kind].toLowerCase() : ""}?`}
        description={toggling?.isActive ? `${toggleName} can no longer be selected for new assignments. Existing students, results and history keep their records.` : `${toggleName} becomes selectable for new assignments again.`}
        confirmLabel={toggling?.isActive ? (archiveWord ? "Archive" : "Deactivate") : (archiveWord ? "Restore" : "Activate")}
        onConfirm={confirmToggle}
      />

      {deleting && (
        <DeleteImpactDialog
          open
          onOpenChange={(o) => !o && setDeleting(null)}
          target={{ type: DELETION_TYPE[deleting.kind], id: deleting.id, kindLabel: capital(KIND_META[deleting.kind].singular), name: deleting.name }}
          deleteUrl={`/api/v1/admin/structure/${deleting.kind}/${deleting.id}`}
          simpleDescription={`"${deleting.name}" will be permanently deleted. Nothing else is deleted with it.`}
          onDeleted={() => { setSelectedId(null); refresh(); }}
        />
      )}
    </section>
  );
}
