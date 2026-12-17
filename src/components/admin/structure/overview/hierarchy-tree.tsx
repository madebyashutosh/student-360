"use client";

import { ChevronRight, Network, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { HierarchyData, HierarchyNode } from "@/modules/institution";

/** Sections beyond this many are folded behind a button so a program with many admission years stays scannable. */
const SECTION_PREVIEW = 12;

const KIND_LABEL: Record<HierarchyNode["kind"], string> = { schools: "School", departments: "Department", programs: "Program", sections: "Section" };
const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

/** Expand/collapse-all signal; nodes that mount after it start in the chosen state. */
const TreeControl = createContext({ epoch: 0, expanded: true });

function summary(node: HierarchyNode): string {
  const { counts } = node;
  switch (node.kind) {
    case "schools": return [plural(counts.departments, "department"), plural(counts.programs, "program"), plural(counts.sections, "section")].join(" · ");
    case "departments": return [plural(counts.programs, "program"), plural(counts.sections, "section")].join(" · ");
    case "programs": return [plural(counts.sections, "section"), plural(node.students ?? 0, "student")].join(" · ");
    case "sections": return [node.detail, plural(node.students ?? 0, "student")].filter(Boolean).join(" · ");
  }
}

/** Children sit under a thin vertical guide; each row draws its own short horizontal connector. */
function Branch({ children }: { children: React.ReactNode }) {
  return <ul className="ml-[11px] border-l pl-3">{children}</ul>;
}

const LINK = "text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

function Toggle({ open, label, onToggle }: { open: boolean; label: string; onToggle: () => void }) {
  return (
    <button type="button" aria-expanded={open} aria-label={`${open ? "Collapse" : "Expand"} ${label}`} onClick={onToggle} className="inline-flex size-5 shrink-0 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
      <ChevronRight className={cn("size-3.5", open && "rotate-90")} aria-hidden />
    </button>
  );
}

/** Below `xl` the row wraps freely; from `xl` it is a fixed-column grid so counts, issues and actions line up at every depth. */
function Row({ node, hasChildren, open, onToggle }: { node: HierarchyNode; hasChildren: boolean; open: boolean; onToggle: () => void }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 rounded-md py-1 pr-1 hover:bg-muted/50 xl:grid xl:grid-cols-[minmax(0,1fr)_17rem_13rem_9.5rem] xl:gap-x-4">
      <div className="flex min-w-0 items-center gap-2">
        {hasChildren ? <Toggle open={open} label={node.label} onToggle={onToggle} /> : <span aria-hidden className="size-5 shrink-0" />}
        <span className={cn("min-w-0 truncate text-sm", node.kind === "schools" ? "font-semibold" : "font-medium", !node.isActive && "text-muted-foreground")} title={`${KIND_LABEL[node.kind]}: ${node.label}`}>{node.label}</span>
        {node.code && <span className="shrink-0 font-mono text-xs text-muted-foreground">{node.code}</span>}
        {!node.isActive && <span className="shrink-0 text-xs text-muted-foreground">(inactive)</span>}
      </div>
      <span className="text-xs text-muted-foreground">{summary(node)}</span>
      <span className="text-xs text-warning ">
        {node.issues.length > 0 && (
          <span className="inline-flex items-center gap-1"><TriangleAlert className="size-3.5 shrink-0" aria-hidden />{node.issues.join(" · ")}</span>
        )}
      </span>
      <span className="ml-auto flex shrink-0 items-center gap-3 text-xs xl:ml-0 xl:justify-end">
        <Link href={`/admin/structure?tab=references&kind=${node.kind}&id=${node.id}`} className={LINK}>References</Link>
        <Link href={`/admin/structure?tab=hierarchy&kind=${node.kind}`} className={LINK}>Manage</Link>
      </span>
    </div>
  );
}

function Node({ node, depth }: { node: HierarchyNode; depth: number }) {
  const ctl = useContext(TreeControl);
  const [open, setOpen] = useState(() => (ctl.epoch > 0 ? ctl.expanded : depth <= 2));
  const [epoch, setEpoch] = useState(ctl.epoch);
  const [showAll, setShowAll] = useState(false);
  if (epoch !== ctl.epoch) { setEpoch(ctl.epoch); setOpen(ctl.expanded); }

  const foldable = node.kind === "programs";
  const children = foldable && !showAll ? node.children.slice(0, SECTION_PREVIEW) : node.children;
  const hidden = node.children.length - children.length;
  return (
    <li className="relative before:absolute before:-left-3 before:top-4 before:h-px before:w-3 before:bg-border">
      <Row node={node} hasChildren={node.children.length > 0} open={open} onToggle={() => setOpen((o) => !o)} />
      {node.children.length > 0 && open && (
        <Branch>
          {children.map((c) => <Node key={c.id} node={c} depth={depth + 1} />)}
          {hidden > 0 && (
            <li className="py-1 pl-6">
              <button type="button" onClick={() => setShowAll(true)} className={cn("text-xs", LINK)}>Show {plural(hidden, "more section")}</button>
            </li>
          )}
        </Branch>
      )}
    </li>
  );
}

function RootRow({ data, open, onToggle }: { data: HierarchyData; open: boolean; onToggle: () => void }) {
  const t = data.totals;
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-x-2 gap-y-0.5 py-1 pr-1">
      <Toggle open={open} label="institution" onToggle={onToggle} />
      <span className="text-sm font-semibold">Institution</span>
      <span className="text-xs text-muted-foreground">{[plural(t.schools, "school"), plural(t.departments, "department"), plural(t.programs, "program"), plural(t.sections, "section"), plural(t.students, "student")].join(" · ")}</span>
    </div>
  );
}

export function HierarchyTree({ data, canCreate }: { data: HierarchyData; canCreate: boolean }) {
  const [control, setControl] = useState({ epoch: 0, expanded: true });
  const [rootOpen, setRootOpen] = useState(true);
  const empty = data.schools.length === 0 && data.unassigned.length === 0;
  const setAll = (expanded: boolean) => { setRootOpen(true); setControl((c) => ({ epoch: c.epoch + 1, expanded })); };

  return (
    <section id="hierarchy" aria-labelledby="hierarchy-title" className="scroll-mt-4 rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-2.5">
        <div className="min-w-0">
          <h2 id="hierarchy-title" className="text-sm font-semibold">Institutional hierarchy</h2>
          <p className="text-xs text-muted-foreground">Institution → schools → departments → programs → sections. Counts are active entries only.</p>
        </div>
        {!empty && (
          <div className="ml-auto flex items-center gap-1">
            <span className={cn("mr-2 text-xs", data.issueCount > 0 ? "text-warning" : "text-muted-foreground")}>
              {data.issueCount > 0 ? `${data.issueCount.toLocaleString()} ${data.issueCount === 1 ? "entry needs" : "entries need"} attention` : "No structural issues"}
            </span>
            <Button size="sm" variant="ghost" onClick={() => setAll(true)}>Expand all</Button>
            <Button size="sm" variant="ghost" onClick={() => setAll(false)}>Collapse all</Button>
          </div>
        )}
      </div>
      {empty ? (
        <div className="p-4">
          <EmptyState
            icon={Network}
            title="No structure yet"
            description="Start with a school, then add its departments, programs and sections. The hierarchy appears here as you build it."
            action={canCreate ? <Button asChild><Link href="/admin/structure?tab=hierarchy&kind=schools&new=1"><Plus /> Add school</Link></Button> : undefined}
          />
        </div>
      ) : (
        <TreeControl.Provider value={control}>
          <div className="max-h-[40rem] overflow-auto px-3 py-2">
            <RootRow data={data} open={rootOpen} onToggle={() => setRootOpen((o) => !o)} />
            {rootOpen && (
              <Branch>
                {data.schools.map((s) => <Node key={s.id} node={s} depth={1} />)}
                {data.unassigned.length > 0 && (
                  <li className="relative before:absolute before:-left-3 before:top-4 before:h-px before:w-3 before:bg-border">
                    <div className="flex min-h-8 items-center gap-2 py-1 pl-7 text-xs">
                      <span className="inline-flex items-center gap-1 text-warning"><TriangleAlert className="size-3.5" aria-hidden />Departments without a school</span>
                      <span className="text-muted-foreground">{plural(data.unassigned.length, "department")}</span>
                    </div>
                    <Branch>{data.unassigned.map((d) => <Node key={d.id} node={d} depth={2} />)}</Branch>
                  </li>
                )}
              </Branch>
            )}
          </div>
        </TreeControl.Provider>
      )}
    </section>
  );
}
