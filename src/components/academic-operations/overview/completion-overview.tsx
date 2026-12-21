import { CalendarCheck2, CalendarClock, CalendarX2, CheckCircle2, Hourglass, ListChecks, Plus } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { OverviewData } from "@/modules/academic-operations/shared";
import { CountUp } from "./count-up";
import { PANEL } from "./motion";

type Totals = OverviewData["totals"];

const R = 66;
const C = 2 * Math.PI * R;

const RO = R + 7;
const RI = R - 7;
const CORNER = 2.5;
const point = (r: number, theta: number) => `${(80 + r * Math.sin(theta)).toFixed(2)} ${(80 - r * Math.cos(theta)).toFixed(2)}`;

/** An annular sector from the top, clockwise, with slightly rounded corners. */
function sector(share: number): string {
  const end = share * 2 * Math.PI;
  const large = end > Math.PI ? 1 : 0;
  const dO = CORNER / RO;
  const dI = CORNER / RI;
  return [
    `M ${point(RO, dO)}`,
    `A ${RO} ${RO} 0 ${large} 1 ${point(RO, end - dO)}`,
    `Q ${point(RO, end)} ${point(RO - CORNER, end)}`,
    `L ${point(RI + CORNER, end)}`,
    `Q ${point(RI, end)} ${point(RI, end - dI)}`,
    `A ${RI} ${RI} 0 ${large} 0 ${point(RI, dI)}`,
    `Q ${point(RI, 0)} ${point(RI + CORNER, 0)}`,
    `L ${point(RO - CORNER, 0)}`,
    `Q ${point(RO, 0)} ${point(RO, dO)}`,
    "Z",
  ].join(" ");
}

function Ring({ totals, pct }: { totals: Totals; pct: number }) {
  const maskId = useId();
  const scheduledShare = totals.required ? Math.min(1, totals.scheduled / totals.required) : 0;
  const completedShare = totals.required ? Math.min(1, totals.completed / totals.required) : 0;
  // A complete ring has no ends to round, so it is a plain stroke.
  const arc = (share: number, fill: string, stroke: string) =>
    share <= 0 ? null : share >= 0.999 ? <circle cx="80" cy="80" r={R} fill="none" strokeWidth="14" className={stroke} /> : <path d={sector(share)} className={fill} />;
  return (
    <div className="relative size-44 shrink-0">
      <svg viewBox="0 0 160 160" className="size-full" role="img" aria-label={`${pct}% of required lectures completed: ${totals.completed} of ${totals.required}`}>
        <circle cx="80" cy="80" r={R} fill="none" strokeWidth="14" className="stroke-muted" />
        <defs>
          <mask id={maskId}>
            <circle cx="80" cy="80" r={R} fill="none" stroke="white" strokeWidth="20" strokeDasharray={C} strokeDashoffset={0} transform="rotate(-90 80 80)" className="ops-ring" style={{ "--ring-length": C } as React.CSSProperties} />
          </mask>
        </defs>
        <g mask={`url(#${maskId})`}>
          {arc(scheduledShare, "fill-chart-3/50", "stroke-chart-3/50")}
          {arc(completedShare, "fill-chart-active", "stroke-chart-active")}
        </g>
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <CountUp value={pct} suffix="%" className="text-3xl font-bold tabular-nums" />
        <span className="text-xs text-muted-foreground">completed</span>
      </div>
    </div>
  );
}

function Segments({ totals }: { totals: Totals }) {
  const pendingScheduled = Math.max(0, totals.scheduled - totals.completed);
  const parts = [
    { label: "Completed", value: totals.completed, className: "bg-chart-active" },
    { label: "Scheduled, not yet completed", value: pendingScheduled, className: "bg-chart-3/60" },
    { label: "Unscheduled", value: totals.unscheduled, className: "bg-chart-inactive" },
  ];
  const label = parts.map((p) => `${p.label}: ${p.value}`).join("; ");
  return (
    <div className="space-y-1.5">
      <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`Required lectures. ${label}`}>
        {parts.map((p, i) => (
          <div key={p.label} title={`${p.label}: ${p.value.toLocaleString()}`} className={`ops-grow ${p.className}`} style={{ width: `${totals.required ? (p.value / totals.required) * 100 : 0}%`, "--ops-delay": `${i * 90}ms` } as React.CSSProperties} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${p.className}`} aria-hidden />
            {p.label} <span className="font-medium tabular-nums text-foreground">{p.value.toLocaleString()}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Figure({ icon, label, value, hint }: { icon: ReactNode; label: string; value: number; hint: string }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</dt>
      <dd className="text-xl font-semibold tabular-nums"><CountUp value={value} /></dd>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Required-lecture completion. Every figure is the backend's own total; nothing is recalculated here. */
export function CompletionOverview({ totals }: { totals: Totals }) {
  const pct = totals.required ? Math.round((totals.completed / totals.required) * 100) : 0;
  const icon = "size-3.5";
  return (
    <section aria-labelledby="ops-completion" className={`${PANEL} p-4`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ops-completion" className="text-sm font-semibold">Lecture completion</h2>
        <p className="text-xs text-muted-foreground">{totals.completed.toLocaleString()} of {totals.required.toLocaleString()} required lectures completed · {totals.plans} lecture plan(s)</p>
      </div>
      <div className="flex flex-col items-center gap-6 md:flex-row md:items-center">
        <Ring totals={totals} pct={pct} />
        <div className="w-full min-w-0 flex-1 space-y-5">
          <Segments totals={totals} />
          <dl className="grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 xl:grid-cols-5">
            <Figure icon={<ListChecks className={icon} aria-hidden />} label="Required" value={totals.required} hint="From the lecture plans" />
            <Figure icon={<CalendarClock className={`${icon} text-chart-3`} aria-hidden />} label="Scheduled" value={totals.scheduled} hint="Required with a live slot" />
            <Figure icon={<CheckCircle2 className={`${icon} text-chart-active`} aria-hidden />} label="Completed" value={totals.completed} hint="Required, conducted" />
            <Figure icon={<Hourglass className={`${icon} text-chart-pending`} aria-hidden />} label="Pending" value={totals.pending} hint="Required minus completed" />
            <Figure icon={<CalendarX2 className={icon} aria-hidden />} label="Unscheduled" value={totals.unscheduled} hint="Required, no live slot" />
          </dl>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground"><Plus className={icon} aria-hidden />Extra classes</span>
            <span className="inline-flex items-center gap-1.5"><CalendarCheck2 className={icon} aria-hidden />Scheduled <b className="tabular-nums text-foreground">{totals.extraScheduled.toLocaleString()}</b></span>
            <span className="inline-flex items-center gap-1.5"><CheckCircle2 className={icon} aria-hidden />Completed <b className="tabular-nums text-foreground">{totals.extraCompleted.toLocaleString()}</b></span>
            <span>Not part of the requirement; they never reduce pending.</span>
          </div>
        </div>
      </div>
    </section>
  );
}
