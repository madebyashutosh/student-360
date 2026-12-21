import { AlertTriangle, ArrowUpRight, CalendarCheck2, CheckCircle2, Library, Percent, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL } from "@/components/academic-operations/overview/motion";
import { formatPercent } from "@/components/attendance/attendance-ui";
import { cn } from "@/lib/utils";
import { ELIGIBILITY_LABELS, ELIGIBILITY_STATUSES, type AttendanceDashboard, type EligibilityStatus } from "@/modules/attendance/shared";

export const STATUS_BAR: Record<EligibilityStatus, string> = { ELIGIBLE: "bg-chart-active", BELOW_THRESHOLD: "bg-chart-pending", NOT_EVALUATED: "bg-chart-inactive" };
const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
const delay = (i: number) => ({ "--ops-delay": `${i * 90}ms` }) as React.CSSProperties;

function Kpi({ icon: Icon, tone, label, hint, children }: { icon: LucideIcon; tone: string; label: string; hint: string; children: ReactNode }) {
  return (
    <div className={cn(PANEL, "flex min-w-0 flex-col gap-1.5 px-4 py-3")}>
      <dt className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className={cn("size-3.5", tone)} aria-hidden />{label}</dt>
      <dd className="flex flex-col gap-1.5">{children}</dd>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function Meter({ label, value, max, className }: { label: string; value: number; max: number; className: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-md bg-muted" role="img" aria-label={label}>
      <div className={cn("ops-grow h-full rounded-md", className)} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

/** Headline figures. Percentages here are shares of counts the dashboard already reports, never targets. */
export function KpiRow({ d }: { d: AttendanceDashboard }) {
  const pairs = ELIGIBILITY_STATUSES.reduce((n, s) => n + d.counts[s], 0);
  const evaluated = d.counts.ELIGIBLE + d.counts.BELOW_THRESHOLD;
  const withSessions = d.subjectStats.filter((s) => s.sessions > 0).length;
  const big = "text-2xl font-semibold leading-none tabular-nums";
  const belowShare = share(d.counts.BELOW_THRESHOLD, evaluated);
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Kpi icon={Users} tone="text-chart-3" label="Students tracked" hint="In the current selection"><span className={big}><CountUp value={d.studentsTracked} /></span></Kpi>
      <Kpi icon={Library} tone="text-chart-6" label="Subjects" hint={`${withSessions} with sessions · ${d.subjects - withSessions} without`}>
        <span className={big}><CountUp value={d.subjects} /></span>
        {d.subjects > 0 && <Meter label={`${withSessions} of ${d.subjects} subjects have conducted sessions`} value={withSessions} max={d.subjects} className="bg-chart-6" />}
      </Kpi>
      <Kpi icon={CalendarCheck2} tone="text-chart-3" label="Sessions conducted" hint={d.openSessions > 0 ? `Submitted · ${d.openSessions.toLocaleString()} still open` : "Submitted sessions"}><span className={big}><CountUp value={d.sessionsConducted} /></span></Kpi>
      <Kpi icon={Percent} tone="text-chart-active" label="Overall attendance" hint="Attended ÷ conducted">
        <span className={big}>{formatPercent(d.overallPercent)}</span>
        {d.overallPercent !== null && <Meter label={`Overall attendance ${formatPercent(d.overallPercent)}`} value={d.overallPercent} max={100} className="bg-chart-active" />}
      </Kpi>
      <Kpi icon={AlertTriangle} tone={d.counts.BELOW_THRESHOLD > 0 ? "text-chart-pending" : "text-muted-foreground"} label="Below threshold" hint={belowShare === null ? "Student-subject pairs" : `${belowShare}% of ${evaluated.toLocaleString()} evaluated pairs`}>
        <span className={cn(big, d.counts.BELOW_THRESHOLD > 0 && "text-chart-pending")}><CountUp value={d.counts.BELOW_THRESHOLD} /></span>
        {evaluated > 0 && <Meter label={`${d.counts.BELOW_THRESHOLD} of ${evaluated} evaluated student-subject pairs are below threshold`} value={d.counts.BELOW_THRESHOLD} max={evaluated} className="bg-chart-pending" />}
        <span className="sr-only">{pairs} student-subject pairs in total</span>
      </Kpi>
    </dl>
  );
}

/** Eligibility across student-subject pairs (one student in three subjects is three pairs). */
export function EligibilityPanel({ d, filterQuery }: { d: AttendanceDashboard; filterQuery: string }) {
  const total = ELIGIBILITY_STATUSES.reduce((n, s) => n + d.counts[s], 0);
  return (
    <section aria-labelledby="eligibility" className={cn(PANEL, "p-4")}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="eligibility" className="text-sm font-semibold">Eligibility distribution</h2>
        <p className="text-xs text-muted-foreground">{total.toLocaleString()} student–subject pairs</p>
      </div>
      <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`Eligibility of ${total} student-subject pairs: ${ELIGIBILITY_STATUSES.map((s) => `${ELIGIBILITY_LABELS[s]} ${d.counts[s]}`).join(", ")}`}>
        {ELIGIBILITY_STATUSES.map((s, i) => <div key={s} title={`${ELIGIBILITY_LABELS[s]}: ${d.counts[s]}`} className={cn("ops-grow", STATUS_BAR[s])} style={{ width: `${total ? (d.counts[s] / total) * 100 : 0}%`, ...delay(i) }} />)}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {ELIGIBILITY_STATUSES.map((s) => (
          <li key={s}>
            <Link href={`/attendance/eligibility?${filterQuery}${filterQuery ? "&" : ""}status=${s}`} className="group flex items-center justify-between gap-2 rounded-md px-1 py-0.5 outline-none hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring">
              <span className="inline-flex items-center gap-2"><span className={cn("size-2.5 rounded-sm", STATUS_BAR[s])} aria-hidden />{ELIGIBILITY_LABELS[s]}</span>
              <span className="tabular-nums"><b>{d.counts[s].toLocaleString()}</b> <span className="text-xs text-muted-foreground">{share(d.counts[s], total) ?? 0}%</span></span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">Counts are per student and subject, not per student. Not yet evaluated means no session has been conducted or no threshold applies.</p>
    </section>
  );
}

/** The subjects with the most students below threshold, read straight from the subject rows. */
export function AttentionPanel({ d, linkFor }: { d: AttendanceDashboard; linkFor: (subjectId: string) => string }) {
  const flagged = d.subjectStats.filter((s) => s.below > 0).sort((a, b) => b.below - a.below || (a.percent ?? 101) - (b.percent ?? 101) || a.code.localeCompare(b.code));
  const top = flagged.slice(0, 5);
  const withSessions = d.subjectStats.filter((s) => s.sessions > 0).length;
  const without = d.subjectStats.length - withSessions;
  return (
    <section aria-labelledby="attention" className={PANEL}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="attention" className="text-sm font-semibold">Subjects needing attention</h2>
        <p className="text-xs text-muted-foreground">{flagged.length === 0 ? "None with students below threshold" : `Top ${top.length} of ${flagged.length} by students below threshold`}</p>
      </div>
      {top.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground"><CheckCircle2 className="size-4 text-chart-active" aria-hidden />No evaluated subject has students below the threshold.</p>
      ) : (
        <ul className="divide-y">
          {top.map((s) => (
            <li key={s.subjectId}>
              <Link href={linkFor(s.subjectId)} className="group flex flex-col gap-1.5 px-4 py-2.5 outline-none hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate"><span className="font-mono text-xs">{s.code}</span> <span className="font-medium">{s.name}</span></span>
                  <span className="inline-flex shrink-0 items-center gap-2 tabular-nums"><b className="text-chart-pending">{s.below}</b><span className="text-xs text-muted-foreground">of {s.evaluated} below · {formatPercent(s.percent)}</span><ArrowUpRight className="size-3.5 text-muted-foreground group-hover:text-foreground" aria-hidden /></span>
                </div>
                <Meter label={`${s.below} of ${s.evaluated} students below threshold in ${s.code}`} value={s.below} max={s.evaluated} className="bg-chart-pending" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">
        Session coverage: <b className="tabular-nums text-foreground">{withSessions}</b> of {d.subjectStats.length} subject(s) have conducted sessions{without > 0 ? `; ${without} not yet evaluated or without sessions` : ""}.
      </p>
    </section>
  );
}
