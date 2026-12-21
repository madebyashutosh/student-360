import { Building2, Link2, Puzzle, BookOpen, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import type { ReferenceGroup } from "@/modules/references/types";

const ICON: Record<string, LucideIcon> = { subjects: BookOpen, departments: Building2, modules: Puzzle };
const SHOWN = 6;

function Item({ item }: { item: ReferenceGroup["items"][number] }) {
  const label = item.href ? <Link href={item.href} className={cn("block truncate rounded-md font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring", item.unavailable && "text-muted-foreground")} title={item.label}>{item.label}</Link> : <span className={cn("block truncate font-medium", item.unavailable && "text-muted-foreground")} title={item.label}>{item.label}</span>;
  return (
    <li className="flex min-w-0 items-center justify-between gap-2 py-1">
      <div className="min-w-0">{label}{item.sublabel && <span className="block truncate text-xs text-muted-foreground">{item.sublabel}</span>}</div>
      {item.badge && <StatusBadge status={item.badge.tone}>{item.badge.text}</StatusBadge>}
    </li>
  );
}

/** The same reference groups as the shared panel, laid out compactly: icon, count, six rows and the rest on demand. */
export function ReferencesPanel({ groups }: { groups: ReferenceGroup[] }) {
  return (
    <section aria-labelledby="references" className="rounded-lg border bg-card">
      <h2 id="references" className="flex items-center gap-2 border-b px-4 py-2 text-sm font-semibold"><Link2 className="size-4 text-muted-foreground" aria-hidden />References</h2>
      <div className="grid gap-px bg-border md:grid-cols-3">
        {groups.map((g) => {
          const Icon = ICON[g.key] ?? Link2;
          return (
            <div key={g.key} className="min-w-0 bg-card p-3">
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-medium"><Icon className="size-3.5 text-muted-foreground" aria-hidden />{g.label}</h3>
                <span className="rounded-md border px-1.5 text-xs tabular-nums text-muted-foreground" aria-label={`${g.count} related`}>{g.count}</span>
              </div>
              {g.items.length === 0 ? <p className="text-xs text-muted-foreground">{g.emptyText}</p> : (
                <>
                  <ul className="divide-y text-sm">{g.items.slice(0, SHOWN).map((i) => <Item key={i.id} item={i} />)}</ul>
                  {g.items.length > SHOWN && (
                    <details className="group">
                      <summary className="cursor-pointer list-none rounded py-1 text-xs text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring group-open:hidden">Show {g.items.length - SHOWN} more</summary>
                      <ul className="divide-y border-t text-sm">{g.items.slice(SHOWN).map((i) => <Item key={i.id} item={i} />)}</ul>
                    </details>
                  )}
                </>
              )}
              {g.count > g.items.length && <p className="mt-1 text-xs text-muted-foreground">Showing {g.items.length} of {g.count}.{g.viewAllHref && <> <Link href={g.viewAllHref} className="text-informational hover:underline">View all</Link></>}</p>}
            </div>
          );
        })}
      </div>
    </section>
  );
}
