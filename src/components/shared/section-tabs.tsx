"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export interface SectionTab {
  href: string;
  label: string;
  /** Route tabs match the pathname; exact avoids highlighting an index tab on every child route. */
  exact?: boolean;
  /** Query-string tabs pass their own active state instead of matching the pathname. */
  active?: boolean;
  count?: number;
}

/** The one tab strip for page sections: route-based (links) or query-based (`?tab=`). */
export function SectionTabs({ label, tabs, hideOn }: { label: string; tabs: SectionTab[]; hideOn?: string[] }) {
  const pathname = usePathname();
  if (hideOn?.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return null;
  return (
    <nav aria-label={label} className="flex gap-1 overflow-x-auto overflow-y-hidden shadow-[inset_0_-1px_0_var(--border)]">
      {tabs.map((t) => {
        const active = t.active ?? (t.exact ? pathname === t.href : pathname.startsWith(t.href));
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "shrink-0 border-b-2 px-3 py-2 text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring",
              active ? "border-informational text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 text-xs tabular-nums text-muted-foreground">{t.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
