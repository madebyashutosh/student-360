import { Link2 } from "lucide-react";
import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { cn } from "@/lib/utils";
import type { ReferenceGroup } from "@/modules/references/types";

/**
 * Platform-wide References panel: the visual style of the Help Center References block, carrying real
 * relationships of one entity. Groups come from `@/modules/references`, already filtered to what the viewer may see.
 */
export function EntityReferences({ title = "References", groups, id = "references" }: { title?: string; groups: ReferenceGroup[]; id?: string }) {
  return (
    <section aria-labelledby={id} className="rounded-lg border bg-card">
      <h2 id={id} className="flex items-center gap-2 border-b px-4 py-2 text-sm font-semibold">
        <Link2 className="size-4 text-muted-foreground" aria-hidden /> {title}
      </h2>
      <div className="grid gap-px bg-border md:grid-cols-2">
        {groups.map((g) => (
          <div key={g.key} className="min-w-0 space-y-2 bg-card p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-sm font-medium">{g.label}</h3>
              <span className="text-xs tabular-nums text-muted-foreground" aria-label={`${g.count} related`}>{g.count}</span>
            </div>
            {g.items.length === 0 ? (
              <p className="text-xs text-muted-foreground">{g.emptyText}</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {g.items.map((item) => (
                  <li key={item.id} className="flex min-w-0 items-start justify-between gap-2">
                    <div className="min-w-0">
                      {item.href ? (
                        <Link href={item.href} className={cn("block truncate rounded-md font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring", item.unavailable && "text-muted-foreground")} title={item.label}>
                          {item.label}
                        </Link>
                      ) : (
                        <span className={cn("block truncate font-medium", item.unavailable && "text-muted-foreground")} title={item.label}>{item.label}</span>
                      )}
                      {item.sublabel && <span className="block truncate text-xs text-muted-foreground" title={item.sublabel}>{item.sublabel}</span>}
                    </div>
                    {item.badge && <StatusBadge status={item.badge.tone}>{item.badge.text}</StatusBadge>}
                  </li>
                ))}
              </ul>
            )}
            {g.count > g.items.length && (
              <p className="text-xs text-muted-foreground">
                Showing {g.items.length} of {g.count}.{" "}
                {g.viewAllHref && <Link href={g.viewAllHref} className="text-informational hover:underline">View all</Link>}
              </p>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
