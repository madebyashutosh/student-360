import { CheckCircle2, ClipboardList, Hourglass, Info, Inbox, Lock, Scale, SearchCheck, ShieldAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL } from "@/components/academic-operations/overview/motion";
import { cn } from "@/lib/utils";
import type { ConductOverview, CountRow } from "@/modules/conduct/shared";

const delay = (i: number) => ({ "--ops-delay": `${i * 90}ms` }) as React.CSSProperties;

function Kpi({ icon: Icon, tone, label, hint, value }: { icon: LucideIcon; tone: string; label: string; hint: string; value: number }) {
  return (
    <div className={cn(PANEL, "flex min-w-0 flex-col gap-1.5 px-4 py-3")}>
      <dt className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden /><span className="truncate">{label}</span></dt>
      <dd className="text-2xl font-semibold leading-none tabular-nums"><CountUp value={value} /></dd>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

interface Part { label: string; value: number; className: string }

function Distribution({ label, parts, base }: { label: string; parts: Part[]; base: number }) {
  return (
    <div className="space-y-1.5">
      <div className="flex h-2.5 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {parts.map((p, i) => <div key={p.label} title={`${p.label}: ${p.value}`} className={cn("ops-grow", p.className)} style={{ width: `${base > 0 ? (p.value / base) * 100 : 0}%`, ...delay(i) }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => <li key={p.label} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", p.className)} aria-hidden />{p.label} <b className="tabular-nums text-foreground">{p.value}</b></li>)}
      </ul>
    </div>
  );
}

function Group({ title, note, children, bar }: { title: string; note: string; children: ReactNode; bar: ReactNode }) {
  return (
    <section className="space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-sm font-semibold">{title}</h2><p className="text-xs text-muted-foreground">{note}</p></div>
      {children}
      {bar}
    </section>
  );
}

/** Both KPI groups with a compact distribution each. Counts are the backend's; groups overlap by design and are never summed. */
export function KpiGroups({ o }: { o: ConductOverview }) {
  const otherStages = Math.max(0, o.totalReported - o.awaitingReview - o.underReview - o.closed);
  const decided = o.confirmed + o.notSubstantiated + o.inconclusive;
  return (
    <div className="space-y-5">
      <Group
        title="Case stages"
        note="Reported incidents are allegations, not findings"
        bar={
          <Distribution
            label="Reported incidents by case stage"
            base={o.totalReported}
            parts={[
              { label: "Awaiting review", value: o.awaitingReview, className: "bg-chart-pending/80" },
              { label: "Under review", value: o.underReview, className: "bg-chart-3" },
              { label: "Closed", value: o.closed, className: "bg-chart-inactive" },
              ...(otherStages > 0 ? [{ label: "Other stages", value: otherStages, className: "bg-muted-foreground/25" }] : []),
            ]}
          />
        }
      >
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Kpi icon={ClipboardList} tone="text-chart-3" label="Reported incidents" value={o.totalReported} hint="Allegations; not findings" />
          <Kpi icon={Inbox} tone="text-chart-pending" label="Awaiting review" value={o.awaitingReview} hint="Reported, not yet picked up" />
          <Kpi icon={SearchCheck} tone="text-chart-3" label="Under review" value={o.underReview} hint="Includes awaiting a response" />
          <Kpi icon={Lock} tone="text-muted-foreground" label="Closed cases" value={o.closed} hint="Also counted under their finding" />
        </dl>
      </Group>
      <Group
        title="Finding outcomes"
        note={`${decided} of ${o.totalReported} reported incident${o.totalReported === 1 ? "" : "s"} have a recorded decision`}
        bar={
          decided > 0 ? (
            <Distribution
              label="Recorded findings"
              base={decided}
              parts={[
                { label: "Confirmed", value: o.confirmed, className: "bg-chart-suspended/80" },
                { label: "Not substantiated", value: o.notSubstantiated, className: "bg-chart-active/80" },
                { label: "Inconclusive", value: o.inconclusive, className: "bg-chart-pending/60" },
              ]}
            />
          ) : (
            <p className="text-xs text-muted-foreground">No decision has been recorded yet, so there are no findings to show.</p>
          )
        }
      >
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Kpi icon={Scale} tone="text-chart-suspended" label="Confirmed findings" value={o.confirmed} hint="After a recorded decision" />
          <Kpi icon={CheckCircle2} tone="text-chart-active" label="Not substantiated" value={o.notSubstantiated} hint="Decision found no support" />
          <Kpi icon={Hourglass} tone="text-chart-pending" label="Inconclusive" value={o.inconclusive} hint="Decision could not conclude" />
        </dl>
      </Group>
    </div>
  );
}

export function NoteBanner() {
  return (
    <aside className="flex items-start gap-2.5 rounded-lg border border-dashed bg-background/40 px-4 py-2.5 text-xs text-muted-foreground">
      <Info className="mt-0.5 size-3.5 shrink-0 text-chart-3" aria-hidden />
      <p>Closed cases are also counted under their finding, so the stage and finding groups overlap. These figures describe process, not individuals; no student or allegation detail is shown here.</p>
    </aside>
  );
}

/** Counts as bars relative to the largest row. The leader is the most reported, which says nothing about findings. */
export function CountBars({ title, rows, empty, caption, tag }: { title: string; rows: CountRow[]; empty: string; caption?: string; tag?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const leader = tag && rows.length > 1 ? rows.reduce((a, b) => (b.count > a.count ? b : a)) : null;
  return (
    <section className={PANEL} aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {caption && <p className="text-xs text-muted-foreground">{caption}</p>}
      </div>
      {rows.length === 0 ? <p className="flex items-center gap-2 p-4 text-sm text-muted-foreground"><ShieldAlert className="size-4" aria-hidden />{empty}</p> : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.key} className="space-y-1.5 px-4 py-2.5 transition-colors hover:bg-muted/40" title={`${r.label}: ${r.count} reported`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words font-medium">{r.label}{leader && r.key === leader.key && <span className="ml-2 text-xs font-normal text-muted-foreground">{tag}</span>}</span>
                <span className="shrink-0 font-semibold tabular-nums">{r.count.toLocaleString()}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-md bg-muted" role="img" aria-label={`${r.label}: ${r.count} reported`}>
                <div className={cn("ops-grow h-full rounded-md", leader && r.key === leader.key ? "bg-chart-3" : "bg-chart-3/60")} style={{ width: `${(r.count / max) * 100}%` }} />
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
