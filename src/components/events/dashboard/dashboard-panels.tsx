import { Award, CalendarDays, CircleCheck, ClipboardCheck, Crown, Medal, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL } from "@/components/academic-operations/overview/motion";
import { cn } from "@/lib/utils";
import { AWARD_CATEGORIES, type CountRow, type EventsDashboard } from "@/modules/events/shared";

function Kpi({ icon: Icon, tone, label, hint, children, href }: { icon: LucideIcon; tone: string; label: string; hint: ReactNode; children: ReactNode; href?: string }) {
  const body = (
    <>
      <dt className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className={cn("size-3.5 shrink-0", tone)} aria-hidden /><span className="truncate">{label}</span></dt>
      <dd className="flex flex-col gap-1.5">{children}</dd>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </>
  );
  const cls = cn(PANEL, "flex min-w-0 flex-col gap-1.5 px-4 py-3");
  return href ? <Link href={href} className={cn(cls, "outline-none focus-visible:ring-2 focus-visible:ring-ring")}>{body}</Link> : <div className={cls}>{body}</div>;
}

function Meter({ label, value, max, className }: { label: string; value: number; max: number; className: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-md bg-muted" role="img" aria-label={label}>
      <div className={cn("ops-grow h-full rounded-md", className)} style={{ width: `${max > 0 ? Math.min(100, (value / max) * 100) : 0}%` }} />
    </div>
  );
}

/** Headline figures. Records are not students: participation counts records, and nothing here is summed across the two. */
export function KpiRow({ d }: { d: EventsDashboard }) {
  const big = "text-2xl font-semibold leading-none tabular-nums";
  const awardRows = d.byCategory.filter((c) => (AWARD_CATEGORIES as readonly string[]).includes(c.key));
  const topAward = [...awardRows].sort((a, b) => b.count - a.count)[0];
  const total = d.eventsConducted + d.upcomingEvents;
  return (
    <dl className={cn("grid grid-cols-2 gap-3 sm:grid-cols-3", d.pendingVerifications !== null ? "lg:grid-cols-5" : "lg:grid-cols-4")}>
      <Kpi icon={CalendarDays} tone="text-chart-3" label="Events conducted" hint={`${d.upcomingEvents.toLocaleString()} upcoming`} href="/events/list">
        <span className={big}><CountUp value={d.eventsConducted} /></span>
        {total > 0 && <Meter label={`${d.eventsConducted} of ${total} events conducted, ${d.upcomingEvents} upcoming`} value={d.eventsConducted} max={total} className="bg-chart-3" />}
      </Kpi>
      <Kpi icon={Users} tone="text-chart-6" label="Student participation records" hint="Verified records, not unique students" href="/events/participation"><span className={big}><CountUp value={d.participationRecords} /></span></Kpi>
      <Kpi icon={CircleCheck} tone="text-chart-active" label="Verified achievements" hint="Approved records" href="/events/achievements"><span className={big}><CountUp value={d.verifiedAchievements} /></span></Kpi>
      {d.pendingVerifications !== null && (
        <Kpi icon={ClipboardCheck} tone={d.pendingVerifications > 0 ? "text-chart-pending" : "text-muted-foreground"} label="Pending verifications" hint="Pending or under review · not counted above" href="/events/queue">
          <span className={cn(big, d.pendingVerifications > 0 && "text-chart-pending")}><CountUp value={d.pendingVerifications} /></span>
        </Kpi>
      )}
      <Kpi icon={Award} tone="text-chart-7" label="Awards and recognitions" hint={topAward ? `Most: ${topAward.label} (${topAward.count})` : "Awards, academic, leadership, contribution"}>
        <span className={big}><CountUp value={d.awardsAndRecognitions} /></span>
        {d.verifiedAchievements > 0 && <Meter label={`${d.awardsAndRecognitions} of ${d.verifiedAchievements} verified achievements are awards or recognitions`} value={d.awardsAndRecognitions} max={d.verifiedAchievements} className="bg-chart-7" />}
      </Kpi>
    </dl>
  );
}

export function QueueNotice({ pending }: { pending: number | null }) {
  if (!pending) return null;
  return (
    <Link href="/events/queue" className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-l-[3px] border-l-chart-pending bg-card px-4 py-2.5 text-sm outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring">
      <ClipboardCheck className="size-4 text-chart-pending" aria-hidden />
      <span><b className="tabular-nums">{pending}</b> record{pending === 1 ? "" : "s"} waiting for verification. They are not included in the verified figures below.</span>
      <span className="ml-auto text-xs font-medium text-informational">Open the verification queue</span>
    </Link>
  );
}

/** Participation by group: the bar is participation records relative to the largest group; every number stays visible. */
export function ParticipationTable({ title, first, rows }: { title: string; first: string; rows: CountRow[] }) {
  const max = Math.max(1, ...rows.map((r) => r.participations));
  const leader = rows.length > 1 ? rows.reduce((a, b) => (b.participations > a.participations ? b : a)) : null;
  return (
    <section className={PANEL} aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        <p className="text-xs text-muted-foreground">Bars show participation records</p>
      </div>
      {rows.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No data</p> : (
        <div role="table" aria-label={title} className="text-sm">
          <div role="row" className="grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem_4.5rem] gap-2 border-b px-4 py-2 text-xs text-muted-foreground sm:grid-cols-[minmax(0,1fr)_4rem_5.5rem_6rem]">
            <span role="columnheader">{first}</span><span role="columnheader" className="text-right">Students</span><span role="columnheader" className="text-right">Records</span><span role="columnheader" className="text-right">Verified ach.</span>
          </div>
          <ul className="divide-y">
            {rows.map((r) => (
              <li key={r.key} role="row" className="space-y-1.5 px-4 py-2.5 transition-colors hover:bg-muted/40">
                <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_4.5rem_4.5rem] items-baseline gap-2 sm:grid-cols-[minmax(0,1fr)_4rem_5.5rem_6rem]">
                  <span role="cell" className="break-words font-medium">{r.label}{leader && r.key === leader.key && <span className="ml-2 text-xs font-normal text-chart-active">Most records</span>}</span>
                  <span role="cell" className="text-right tabular-nums">{r.students}</span>
                  <span role="cell" className="text-right font-semibold tabular-nums">{r.participations}</span>
                  <span role="cell" className={cn("text-right tabular-nums", r.achievements > 0 ? "font-semibold text-chart-active" : "text-muted-foreground")}>{r.achievements}</span>
                </div>
                <Meter label={`${r.label}: ${r.participations} participation records from ${r.students} students`} value={r.participations} max={max} className="bg-chart-6" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function CategoryPanel({ d }: { d: EventsDashboard }) {
  const rows = [...d.byCategory].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  const max = Math.max(1, ...rows.map((c) => c.count));
  const leader = rows.length > 1 ? rows[0] : null;
  return (
    <section className={PANEL} aria-labelledby="categories">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 id="categories" className="text-sm font-semibold">Achievements by category</h2>
        <p className="text-xs text-muted-foreground">Verified achievements only</p>
      </div>
      {rows.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No verified achievements yet.</p> : (
        <ul className="space-y-3 p-4">
          {rows.map((c) => (
            <li key={c.key} className="space-y-1" title={`${c.label}: ${c.count} verified achievement${c.count === 1 ? "" : "s"}`}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{c.label}{leader && c.key === leader.key && <span className="ml-2 text-xs text-chart-active">Most represented</span>}</span>
                <span className="shrink-0 font-semibold tabular-nums">{c.count}</span>
              </div>
              <Meter label={`${c.label}: ${c.count} verified`} value={c.count} max={max} className={leader && c.key === leader.key ? "bg-chart-active" : "bg-chart-3"} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
const MEDAL = ["text-chart-pending", "text-muted-foreground", "text-chart-1"];

export function TopStudentsPanel({ d }: { d: EventsDashboard }) {
  return (
    <section className={PANEL} aria-labelledby="top">
      <h2 id="top" className="border-b px-4 py-2.5 text-sm font-semibold">Top participating students</h2>
      {d.topStudents.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Students appear here once they have verified achievements.</p> : (
        <ol className="divide-y">
          {d.topStudents.map((t, i) => (
            <li key={t.student.id} className="flex items-center gap-3 px-4 py-2.5 transition-colors hover:bg-muted/40">
              <span className="flex w-6 shrink-0 justify-center" aria-label={`Rank ${i + 1}`}>{i < 3 ? (i === 0 ? <Crown className={cn("size-4", MEDAL[i])} aria-hidden /> : <Medal className={cn("size-4", MEDAL[i])} aria-hidden />) : <span className="text-xs tabular-nums text-muted-foreground">{i + 1}</span>}</span>
              <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted text-xs font-medium text-muted-foreground" aria-hidden>{initials(t.student.name)}</span>
              <div className="min-w-0 flex-1">
                <Link href={`/students/${t.student.id}?tab=events`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{t.student.name}</Link>
                <span className="block truncate font-mono text-xs text-muted-foreground">{t.student.institutionalId ?? "—"}</span>
              </div>
              <dl className="flex shrink-0 gap-4 text-right text-xs">
                <div><dt className="text-muted-foreground">Verified</dt><dd className="text-sm font-semibold tabular-nums text-chart-active">{t.verifiedAchievements}</dd></div>
                <div><dt className="text-muted-foreground">Events</dt><dd className="text-sm font-semibold tabular-nums">{t.participations}</dd></div>
              </dl>
            </li>
          ))}
        </ol>
      )}
      <p className="border-t px-4 py-2 text-xs text-muted-foreground">Ordered by verified achievements, then events participated in.</p>
    </section>
  );
}
