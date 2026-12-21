import { AlertTriangle, CalendarClock, CheckCircle2, ClipboardList, MessageSquare, UserCheck, UserMinus, Users, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL } from "@/components/academic-operations/overview/motion";
import { DonutChart } from "@/components/admin/users/overview-charts";
import { FollowUpBadge, StudentCell } from "@/components/mentoring/mentoring-ui";
import { cn } from "@/lib/utils";
import { formatDate } from "@/lib/utils";
import type { BreakdownRow, FollowUpView, MentoringDashboard, MentoringStudentRow } from "@/modules/mentoring/shared";
import { MoreList } from "./more-list";

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
const delay = (i: number) => ({ "--ops-delay": `${i * 90}ms` }) as React.CSSProperties;

function Kpi({ icon: Icon, tone, label, hint, children, href }: { icon: LucideIcon; tone: string; label: string; hint: string; children: ReactNode; href?: string }) {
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

/** Eight headline figures, grouped by topic. Percentages are shares of counts the dashboard already reports. */
export function KpiRow({ d }: { d: MentoringDashboard }) {
  const big = "text-2xl font-semibold leading-none tabular-nums";
  const coverage = pct(d.studentsWithMentor, d.studentsInScope);
  const upcoming = Math.max(0, d.pendingFollowUps - d.overdueFollowUps);
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Kpi icon={UserCheck} tone="text-chart-active" label="Students with a mentor" hint={coverage === null ? "No active students" : `${coverage}% of ${d.studentsInScope.toLocaleString()} active students`}>
        <span className={big}><CountUp value={d.studentsWithMentor} /></span>
        {d.studentsInScope > 0 && <Meter label={`${d.studentsWithMentor} of ${d.studentsInScope} active students have a mentor`} value={d.studentsWithMentor} max={d.studentsInScope} className="bg-chart-active" />}
      </Kpi>
      <Kpi icon={UserMinus} tone={d.studentsWithoutMentor > 0 ? "text-chart-pending" : "text-muted-foreground"} label="Without a mentor" hint={d.studentsWithoutMentor > 0 ? "Active students needing assignment" : "Every active student has a mentor"} href={d.studentsWithoutMentor > 0 ? "/mentoring/assignments" : undefined}>
        <span className={cn(big, d.studentsWithoutMentor > 0 && "text-chart-pending")}><CountUp value={d.studentsWithoutMentor} /></span>
      </Kpi>
      <Kpi icon={Users} tone="text-chart-3" label="Active mentors" hint={d.scopeLabel}><span className={big}><CountUp value={d.activeMentors} /></span></Kpi>
      <Kpi icon={MessageSquare} tone="text-chart-3" label="Mentoring sessions" hint="Recorded in total"><span className={big}><CountUp value={d.totalSessions} /></span></Kpi>
      <Kpi icon={ClipboardList} tone={d.studentsWithOpenInterventions > 0 ? "text-chart-pending" : "text-muted-foreground"} label="Students with open interventions" hint="Open, in progress or follow-up" href="/mentoring/interventions">
        <span className={big}><CountUp value={d.studentsWithOpenInterventions} /></span>
        {d.studentsInScope > 0 && <Meter label={`${d.studentsWithOpenInterventions} of ${d.studentsInScope} active students have an open intervention`} value={d.studentsWithOpenInterventions} max={d.studentsInScope} className="bg-chart-pending" />}
      </Kpi>
      <Kpi icon={CalendarClock} tone="text-chart-3" label="Pending follow-ups" hint={`${upcoming.toLocaleString()} not yet due · ${d.overdueFollowUps.toLocaleString()} overdue`} href="/mentoring/follow-ups">
        <span className={big}><CountUp value={d.pendingFollowUps} /></span>
        {d.pendingFollowUps > 0 && <Meter label={`${d.overdueFollowUps} of ${d.pendingFollowUps} pending follow-ups are overdue`} value={d.overdueFollowUps} max={d.pendingFollowUps} className="bg-chart-suspended" />}
      </Kpi>
      <Kpi icon={AlertTriangle} tone={d.overdueFollowUps > 0 ? "text-chart-suspended" : "text-muted-foreground"} label="Overdue follow-ups" hint="Past their due date" href={d.overdueFollowUps > 0 ? "/mentoring/follow-ups?view=overdue" : undefined}>
        <span className={cn(big, d.overdueFollowUps > 0 && "text-chart-suspended")}><CountUp value={d.overdueFollowUps} /></span>
      </Kpi>
      <Kpi icon={CheckCircle2} tone="text-chart-active" label="Resolved interventions" hint="Resolved or closed"><span className={big}><CountUp value={d.resolvedInterventions} /></span></Kpi>
    </dl>
  );
}

/** Coverage donut plus the figures behind it; mentors per student is an average, not a claim of even allocation. */
export function CoveragePanel({ d, mentorLoad }: { d: MentoringDashboard; mentorLoad: { id: string; name: string; activeStudents: number }[] }) {
  const coverage = pct(d.studentsWithMentor, d.studentsInScope);
  const heaviest = [...mentorLoad].sort((a, b) => b.activeStudents - a.activeStudents || a.name.localeCompare(b.name)).slice(0, 4);
  const idle = mentorLoad.filter((m) => m.activeStudents === 0).length;
  const peak = Math.max(1, ...heaviest.map((m) => m.activeStudents));
  return (
    <section aria-labelledby="coverage" className={cn(PANEL, "p-4")}>
      <h2 id="coverage" className="mb-3 text-sm font-semibold">Mentor coverage</h2>
      <DonutChart
        slices={[
          { key: "with", label: "With a mentor", value: d.studentsWithMentor, color: "var(--chart-active)" },
          { key: "without", label: "Without a mentor", value: d.studentsWithoutMentor, color: "var(--chart-pending)", href: d.studentsWithoutMentor > 0 ? "/mentoring/assignments" : undefined },
        ]}
        centerValue={coverage ?? 0}
        centerLabel="% covered"
        percentBase={d.studentsInScope}
        label={`Mentor coverage: ${d.studentsWithMentor} of ${d.studentsInScope} active students have a mentor`}
        emptyText="No active students in this selection"
        detailedLegend
      />
      <dl className="mt-3 grid grid-cols-2 gap-3 border-t pt-3 text-xs text-muted-foreground">
        <div><dt>Active mentors</dt><dd className="text-sm font-semibold tabular-nums text-foreground">{d.activeMentors}</dd></div>
        <div><dt>Students per mentor (average)</dt><dd className="text-sm font-semibold tabular-nums text-foreground">{d.activeMentors > 0 ? (d.studentsWithMentor / d.activeMentors).toFixed(1) : "—"}</dd></div>
      </dl>
      {heaviest.length > 0 && (
        <div className="mt-3 space-y-1.5 border-t pt-3">
          <h3 className="text-xs font-medium text-muted-foreground">Heaviest mentor loads{idle > 0 ? ` · ${idle} mentor(s) with no students` : ""}</h3>
          <p className="text-[0.7rem] text-muted-foreground">Active assignments across all students; allocation is not even and is not filtered by department or batch.</p>
          <ul className="space-y-1.5">
            {heaviest.map((m) => (
              <li key={m.id} className="space-y-1">
                <div className="flex justify-between gap-2 text-xs"><span className="truncate">{m.name}</span><span className="tabular-nums text-muted-foreground">{m.activeStudents}</span></div>
                <Meter label={`${m.name}: ${m.activeStudents} students`} value={m.activeStudents} max={peak} className="bg-chart-3" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Interventions count students (open) and records (resolved); they are shown side by side, never summed. Follow-ups split pending into overdue and not yet due. */
export function SupportPanel({ d }: { d: MentoringDashboard }) {
  const upcoming = Math.max(0, d.pendingFollowUps - d.overdueFollowUps);
  const parts = [
    { label: "Overdue", value: d.overdueFollowUps, className: "bg-chart-suspended" },
    { label: "Pending, not yet due", value: upcoming, className: "bg-chart-3" },
  ];
  return (
    <section aria-labelledby="support" className={cn(PANEL, "space-y-5 p-4")}>
      <h2 id="support" className="text-sm font-semibold">Interventions and follow-ups</h2>
      <div className="space-y-2">
        <h3 className="text-xs font-medium text-muted-foreground">Follow-ups still pending</h3>
        {d.pendingFollowUps === 0 ? <p className="text-sm text-muted-foreground">No pending follow-ups.</p> : (
          <>
            <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`Pending follow-ups: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
              {parts.map((p, i) => <div key={p.label} title={`${p.label}: ${p.value}`} className={cn("ops-grow", p.className)} style={{ width: `${(p.value / d.pendingFollowUps) * 100}%`, ...delay(i) }} />)}
            </div>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
              {parts.map((p) => <li key={p.label} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", p.className)} aria-hidden />{p.label} <b className="tabular-nums text-foreground">{p.value}</b><span className="tabular-nums">({pct(p.value, d.pendingFollowUps)}%)</span></li>)}
            </ul>
          </>
        )}
        <p className="text-xs text-muted-foreground">Completed and cancelled follow-ups are listed under <Link href="/mentoring/follow-ups?view=completed" className="text-informational hover:underline">View all</Link>; the dashboard does not count them.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 border-t pt-4">
        <Link href="/mentoring/interventions" className="rounded-md border bg-background/40 p-3 outline-none transition-colors hover:border-foreground/20 focus-visible:ring-2 focus-visible:ring-ring">
          <p className="text-xs text-muted-foreground">Students with open interventions</p>
          <p className="text-xl font-semibold tabular-nums text-chart-pending">{d.studentsWithOpenInterventions}</p>
          <p className="text-xs text-muted-foreground">Open, in progress or follow-up</p>
        </Link>
        <div className="rounded-md border bg-background/40 p-3">
          <p className="text-xs text-muted-foreground">Resolved interventions</p>
          <p className="text-xl font-semibold tabular-nums text-chart-active">{d.resolvedInterventions}</p>
          <p className="text-xs text-muted-foreground">Records resolved or closed</p>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">A breakdown of interventions by individual status is not part of the dashboard data.</p>
    </section>
  );
}

export function AttentionList({ rows }: { rows: MentoringStudentRow[] }) {
  return (
    <MoreList noun="students">
      {rows.map((r) => (
        <li key={r.student.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <StudentCell student={r.student} />
            <span className="block truncate text-xs text-muted-foreground">{[r.student.department, `Batch ${r.student.admissionYear}`].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-1.5 text-xs">
            {r.overdueFollowUps > 0 && <span className="rounded-md bg-chart-suspended/10 px-1.5 py-0.5 font-medium text-chart-suspended"><AlertTriangle className="mr-1 inline size-3" aria-hidden />{r.overdueFollowUps} overdue</span>}
            {r.highPriorityInterventions > 0 && <span className="rounded-md bg-chart-pending/10 px-1.5 py-0.5 font-medium text-chart-pending">{r.highPriorityInterventions} high priority</span>}
          </div>
        </li>
      ))}
    </MoreList>
  );
}

export function FollowUpList({ items }: { items: FollowUpView[] }) {
  return (
    <MoreList noun="follow-ups">
      {items.map((f) => (
        <li key={f.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <StudentCell student={f.student} />
            <p className="line-clamp-2 text-xs text-muted-foreground">{f.note}</p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1"><FollowUpBadge state={f.state} /><time dateTime={f.dueDate.toISOString()} className="text-xs tabular-nums text-muted-foreground">Due {formatDate(f.dueDate)}</time></div>
        </li>
      ))}
    </MoreList>
  );
}

/** One breakdown (department or batch) as wrapping rows: the numbers stay visible, the bar shows mentor coverage. */
export function Breakdown({ title, rows }: { title: string; rows: BreakdownRow[] }) {
  return (
    <section className={PANEL} aria-label={title}>
      <h2 className="border-b px-4 py-2.5 text-sm font-semibold">{title}</h2>
      {rows.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No data</p> : (
        <ul className="divide-y">
          {rows.map((r) => {
            const c = pct(r.withMentor, r.students);
            return (
              <li key={r.key} className="space-y-1.5 px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words text-sm font-medium">{r.label}</span><span className="shrink-0 text-xs tabular-nums text-muted-foreground">{r.students} student{r.students === 1 ? "" : "s"}</span></div>
                <Meter label={`${r.label}: ${r.withMentor} of ${r.students} students have a mentor`} value={r.withMentor} max={r.students} className="bg-chart-active" />
                <div className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
                  <span><b className="tabular-nums text-foreground">{r.withMentor}</b> with mentor{c !== null ? ` (${c}%)` : ""}</span>
                  <span><b className={cn("tabular-nums", r.openInterventions > 0 ? "text-chart-pending" : "text-foreground")}>{r.openInterventions}</b> open interventions</span>
                  <span><b className={cn("tabular-nums", r.overdueFollowUps > 0 ? "text-chart-suspended" : "text-foreground")}>{r.overdueFollowUps}</b> overdue follow-ups</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
