import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";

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

/** Institution summary: a heading with the overall state of the structure over one divided row of linked figures. */
export function StructureSummary({ metrics, issueCount }: { metrics: Metric[]; issueCount: number }) {
  return (
    <section aria-labelledby="summary-title" className="rounded-lg border bg-card">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3">
        <div className="mr-auto min-w-0">
          <h2 id="summary-title" className="text-sm font-semibold">Institution structure</h2>
          <p className="text-xs text-muted-foreground">Schools contain departments, departments offer programs, and programs are divided into sections.</p>
        </div>
        {issueCount > 0
          ? <StatusBadge status="warning">{issueCount.toLocaleString()} {issueCount === 1 ? "unit needs" : "units need"} attention</StatusBadge>
          : <StatusBadge status="success">No structural issues</StatusBadge>}
      </div>
      <dl className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 lg:grid-cols-7">
        {metrics.map((m) => (
          <Link key={m.key} href={m.href} className="flex min-w-0 flex-col bg-card px-4 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <dt className="truncate text-xs text-muted-foreground">{m.label}</dt>
            <dd className="text-lg font-semibold tabular-nums leading-tight">{m.total.toLocaleString()}</dd>
            <span className={m.warn ? "truncate text-xs text-warning" : "truncate text-xs text-muted-foreground"}>{m.active === undefined ? m.note : `${m.active.toLocaleString()} active · ${m.note}`}</span>
          </Link>
        ))}
      </dl>
    </section>
  );
}
