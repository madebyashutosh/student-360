"use client";

import { ArrowUpRight, ChevronDown, Copy } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";
import type { DuplicateGroup } from "@/modules/subjects";

const SHOWN = 5;

function Group({ group }: { group: DuplicateGroup }) {
  return (
    <article className="rounded-md border bg-background/40 transition-colors hover:border-foreground/20">
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2">
        <Copy className="size-4 shrink-0 text-chart-pending" aria-hidden />
        <h3 className="text-sm font-semibold">Same {group.reason}</h3>
        <span className="text-xs text-muted-foreground">{group.subjects.length} subjects</span>
        <span className="ml-auto text-xs text-muted-foreground">Possible duplicate · needs review</span>
      </header>
      <ul className={cn("grid", group.subjects.length <= 3 ? "divide-y divide-border sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0" : "gap-px bg-border sm:grid-cols-2 xl:grid-cols-3")}>
        {group.subjects.map((s) => (
          <li key={s.id} className="min-w-0 bg-card">
            <Link href={`/subjects/${s.id}`} className="group flex h-full min-w-0 items-start gap-2 px-3 py-2.5 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2">
                  <span className={cn("rounded-md border px-1.5 py-0.5 font-mono text-xs", group.reason === "code" && "border-chart-pending/50 text-chart-pending")}>{s.code}</span>
                  {!s.isActive && <span className="text-xs text-muted-foreground">Archived</span>}
                </p>
                <p className={cn("mt-1 break-words text-sm font-medium", group.reason === "name" && "underline decoration-chart-pending/60 decoration-dotted underline-offset-4")}>{s.name}</p>
                <p className="mt-0.5 break-words text-xs text-muted-foreground">{s.departmentName}</p>
              </div>
              <ArrowUpRight className="mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground" aria-hidden />
              <span className="sr-only">Open subject {s.code}</span>
            </Link>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** Every possible-duplicate group is listed; the first few are open and the rest expand smoothly. Nothing is merged or hidden. */
export function DuplicateGroups({ groups }: { groups: DuplicateGroup[] }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const rest = groups.slice(SHOWN);
  return (
    <div className="space-y-3 p-4">
      {groups.slice(0, SHOWN).map((g, i) => <Group key={i} group={g} />)}
      {rest.length > 0 && (
        <div id={id} className={cn("grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
          <div className="overflow-hidden">
            <div className="space-y-3" inert={!open}>{rest.map((g, i) => <Group key={SHOWN + i} group={g} />)}</div>
          </div>
        </div>
      )}
      {rest.length > 0 && (
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((v) => !v)} className="inline-flex items-center gap-1 rounded text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          <ChevronDown className={cn("size-3.5 transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
          {open ? "Show fewer groups" : `Show all ${groups.length} groups`}
        </button>
      )}
    </div>
  );
}
