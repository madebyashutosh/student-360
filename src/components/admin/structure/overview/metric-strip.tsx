import Link from "next/link";

export interface Metric {
  key: string;
  label: string;
  total: number;
  /** Omitted where an active state does not apply (academic years are derived labels). */
  active?: number;
  href: string;
  /** Short secondary line; amber when something is missing. */
  note: string;
  warn?: boolean;
}

/** One compact strip: a divided row of links, not a grid of cards. */
export function MetricStrip({ metrics }: { metrics: Metric[] }) {
  return (
    <section aria-label="Summary" className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3 lg:grid-cols-6">
      {metrics.map((m) => (
        <Link key={m.key} href={m.href} className="flex min-w-0 flex-col gap-0.5 bg-card px-3 py-2.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
          <span className="truncate text-xs font-medium text-muted-foreground">{m.label}</span>
          <span className="text-lg font-semibold tabular-nums leading-tight">{m.total.toLocaleString()}</span>
          <span className={m.warn ? "truncate text-xs text-warning" : "truncate text-xs text-muted-foreground"}>
            {m.active === undefined ? m.note : `${m.active.toLocaleString()} active · ${m.note}`}
          </span>
        </Link>
      ))}
    </section>
  );
}
