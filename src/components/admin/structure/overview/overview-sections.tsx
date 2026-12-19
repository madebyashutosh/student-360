import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { cn, formatDateTime } from "@/lib/utils";
import { AUDIT_ACTION_LABELS, type AuditAction, type AuditEntryView } from "@/modules/audit/shared";
import type { HealthItem } from "@/modules/institution";

const LINK = "text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export interface OverviewCan {
  /** Create rows in the institutional structure. */
  create: boolean;
  /** Create semester calendars (and so academic years). */
  calendarCreate: boolean;
  calendarView: boolean;
}

/** Flat section: a heading row over its content. Callers group sections inside one bordered container. */
function Section({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 id={id} className="text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Panel containing several sections separated by dividers. */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border bg-card", className)}>{children}</div>;
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-4 py-4 text-sm text-muted-foreground">{children}</p>;

/* ------------------------------ configuration ------------------------------ */

export function ConfigHealth({ items }: { items: HealthItem[] }) {
  return (
    <Section id="health-title" title="Configuration health" aside={items.length > 0 ? <span className="text-xs text-muted-foreground">{items.length} {items.length === 1 ? "check needs" : "checks need"} attention</span> : undefined}>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground"><CircleCheck className="size-4 text-success" aria-hidden /> Every configuration check passes.</p>
      ) : (
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-4 py-2">
              <span className={cn("w-8 shrink-0 text-right text-sm font-semibold tabular-nums", i.severity === "warning" ? "text-warning" : "text-informational")}>{i.count.toLocaleString()}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{i.label}</p>
                <p className="text-xs text-muted-foreground">{i.explanation}</p>
              </div>
              <Link href={i.href} className={cn("shrink-0 text-xs", LINK)}>{i.action}</Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function RecentActivity({ entries }: { entries: AuditEntryView[] }) {
  return (
    <Panel>
      <Section id="activity-title" title="Recent activity" aside={<Link href="/admin/structure?tab=history" className={cn("text-xs", LINK)}>View full history</Link>}>
        {entries.length === 0 ? (
          <Empty>No structure changes recorded yet.</Empty>
        ) : (
          <ol className="divide-y">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 px-4 py-1.5 text-sm sm:flex-row sm:items-baseline sm:gap-3">
                <span className="shrink-0 font-medium sm:w-60">{AUDIT_ACTION_LABELS[e.action as AuditAction] ?? e.action}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{e.targetLabel ?? e.summary}{e.actorLabel ? ` · by ${e.actorLabel}` : ""}</span>
                <time dateTime={e.createdAt.toISOString()} className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</time>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </Panel>
  );
}
