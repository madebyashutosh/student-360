import { AlertTriangle, ArrowDown, ArrowUp, FileClock, GraduationCap, Library, TrendingUp, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { CountUp } from "@/components/academic-operations/overview/count-up";
import { PANEL } from "@/components/academic-operations/overview/motion";
import { cn } from "@/lib/utils";
import type { AcademicDashboard } from "@/modules/academics/shared";

type Semester = AcademicDashboard["semesters"][number];

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : null);
const delay = (i: number) => ({ "--ops-delay": `${i * 90}ms` }) as React.CSSProperties;

function Kpi({ icon: Icon, tone, label, children, hint }: { icon: LucideIcon; tone: string; label: string; children: ReactNode; hint: string }) {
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
      <div className={cn("ops-grow h-full rounded-md", className)} style={{ width: `${Math.min(100, (value / max) * 100)}%` }} />
    </div>
  );
}

/** Headline figures. Every number is the dashboard's own; percentages are only shares of counts it already reports. */
export function KpiRow({ d }: { d: AcademicDashboard }) {
  const publishedShare = pct(d.withPublishedResults, d.totalStudents);
  const backlogShare = pct(d.withActiveBacklogs, d.withPublishedResults);
  const big = "text-2xl font-semibold leading-none tabular-nums";
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Kpi icon={Users} tone="text-chart-3" label="Total students" hint="In the current selection">
        <span className={big}><CountUp value={d.totalStudents} /></span>
      </Kpi>
      <Kpi icon={GraduationCap} tone="text-chart-active" label="With published results" hint={publishedShare === null ? "No students in the selection" : `${publishedShare}% of students · at least one published result`}>
        <span className={big}><CountUp value={d.withPublishedResults} /></span>
        {d.totalStudents > 0 && <Meter label={`${d.withPublishedResults} of ${d.totalStudents} students have published results`} value={d.withPublishedResults} max={d.totalStudents} className="bg-chart-active" />}
      </Kpi>
      <Kpi icon={AlertTriangle} tone={d.withActiveBacklogs > 0 ? "text-chart-pending" : "text-muted-foreground"} label="With active backlogs" hint={backlogShare === null ? "Latest attempt failed" : `${backlogShare}% of students with results · latest attempt failed`}>
        <span className={cn(big, d.withActiveBacklogs > 0 && "text-chart-pending")}><CountUp value={d.withActiveBacklogs} /></span>
        {d.withPublishedResults > 0 && <Meter label={`${d.withActiveBacklogs} of ${d.withPublishedResults} students with results have an active backlog`} value={d.withActiveBacklogs} max={d.withPublishedResults} className="bg-chart-pending" />}
      </Kpi>
      <Kpi icon={TrendingUp} tone="text-chart-3" label="Average SGPA" hint="Latest SGPA per student, out of 10">
        <span className={big}>{d.averageSgpa?.toFixed(2) ?? "—"}</span>
        {d.averageSgpa !== null && <Meter label={`Average SGPA ${d.averageSgpa.toFixed(2)} out of 10`} value={d.averageSgpa} max={10} className="bg-chart-3" />}
      </Kpi>
      <Kpi icon={Library} tone="text-chart-6" label="Average CGPA" hint="Credit-weighted per student, out of 10">
        <span className={big}>{d.averageCgpa?.toFixed(2) ?? "—"}</span>
        {d.averageCgpa !== null && <Meter label={`Average CGPA ${d.averageCgpa.toFixed(2)} out of 10`} value={d.averageCgpa} max={10} className="bg-chart-6" />}
      </Kpi>
    </dl>
  );
}

function Split({ label, parts }: { label: string; parts: { label: string; value: number; className: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0);
  return (
    <div className="space-y-1.5">
      <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={`${label}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`}>
        {parts.map((p, i) => <div key={p.label} title={`${p.label}: ${p.value}`} className={cn("ops-grow", p.className)} style={{ width: `${total ? (p.value / total) * 100 : 0}%`, ...delay(i) }} />)}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => <li key={p.label} className="inline-flex items-center gap-1.5"><span className={cn("size-2.5 rounded-sm", p.className)} aria-hidden />{p.label} <b className="tabular-nums text-foreground">{p.value.toLocaleString()}</b>{total > 0 && <span className="tabular-nums">({pct(p.value, total)}%)</span>}</li>)}
      </ul>
    </div>
  );
}

/** Results coverage and backlogs, plus the draft count kept apart because it counts result records, not students. */
export function ResultsPanel({ d }: { d: AcademicDashboard }) {
  const without = Math.max(0, d.totalStudents - d.withPublishedResults);
  return (
    <section aria-labelledby="results" className={cn(PANEL, "space-y-5 p-4")}>
      <h2 id="results" className="text-sm font-semibold">Results and backlogs</h2>
      {d.totalStudents === 0 ? (
        <p className="text-sm text-muted-foreground">No students in this selection.</p>
      ) : (
        <>
          <div className="space-y-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">Students by published results</h3>
            <Split label="Students by published results" parts={[{ label: "With published results", value: d.withPublishedResults, className: "bg-chart-active" }, { label: "Without", value: without, className: "bg-chart-inactive" }]} />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">Active backlogs among students with results</h3>
            {d.withPublishedResults === 0 ? <p className="text-xs text-muted-foreground">No published results yet.</p> : <Split label="Backlogs among students with results" parts={[{ label: "With active backlogs", value: d.withActiveBacklogs, className: "bg-chart-pending" }, { label: "None", value: d.withPublishedResults - d.withActiveBacklogs, className: "bg-chart-active/60" }]} />}
          </div>
        </>
      )}
      {d.pendingDrafts > 0 && (
        <p className="flex items-start gap-2 rounded-md border border-dashed bg-background/40 px-3 py-2 text-xs text-muted-foreground">
          <FileClock className="mt-0.5 size-3.5 shrink-0 text-chart-pending" aria-hidden />
          <span><b className="tabular-nums text-foreground">{d.pendingDrafts.toLocaleString()}</b> draft result record(s) are waiting for review. Drafts are not published and are not included in any figure on this page.</span>
        </p>
      )}
    </section>
  );
}

function extremes(semesters: Semester[]) {
  const withSgpa = semesters.filter((s): s is Semester & { averageSgpa: number } => s.averageSgpa !== null);
  if (withSgpa.length < 2) return null;
  const sorted = [...withSgpa].sort((a, b) => b.averageSgpa - a.averageSgpa || a.semester - b.semester);
  const high = sorted[0];
  const low = sorted[sorted.length - 1];
  return high.averageSgpa === low.averageSgpa ? null : { high, low };
}

/** Where to look first, read from the semester rows only. */
export function PerformanceSummary({ semesters }: { semesters: Semester[] }) {
  const e = extremes(semesters);
  const rated = semesters.filter((s): s is Semester & { passRate: number } => s.passRate !== null);
  const lowPass = rated.length > 1 ? [...rated].sort((a, b) => a.passRate - b.passRate || a.semester - b.semester)[0] : null;
  const rows = [
    e && { icon: ArrowUp, tone: "text-chart-active", label: "Highest average SGPA", value: e.high.averageSgpa.toFixed(2), sub: `Semester ${e.high.semester} · ${e.high.students} students` },
    e && { icon: ArrowDown, tone: "text-chart-pending", label: "Lowest average SGPA", value: e.low.averageSgpa.toFixed(2), sub: `Semester ${e.low.semester} · ${e.low.students} students` },
    lowPass && { icon: AlertTriangle, tone: "text-chart-pending", label: "Lowest pass rate", value: `${lowPass.passRate}%`, sub: `Semester ${lowPass.semester} · first attempts` },
  ].filter((r): r is NonNullable<typeof r> => !!r);
  if (rows.length === 0) return null;
  return (
    <ul className="grid gap-px border-t bg-border sm:grid-cols-3">
      {rows.map((r) => (
        <li key={r.label} className="flex items-center gap-3 bg-card px-4 py-2.5">
          <r.icon className={cn("size-4 shrink-0", r.tone)} aria-hidden />
          <div className="min-w-0"><p className="text-xs text-muted-foreground">{r.label}</p><p className="text-sm"><b className="tabular-nums">{r.value}</b> <span className="text-xs text-muted-foreground">{r.sub}</span></p></div>
        </li>
      ))}
    </ul>
  );
}

/** Per-semester table: values stay visible, bars and tags only add context. */
export function SemesterTable({ semesters }: { semesters: Semester[] }) {
  const e = extremes(semesters);
  const rated = semesters.filter((s): s is Semester & { passRate: number } => s.passRate !== null);
  const lowPass = rated.length > 1 && Math.min(...rated.map((s) => s.passRate)) < Math.max(...rated.map((s) => s.passRate)) ? Math.min(...rated.map((s) => s.passRate)) : null;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th scope="col" className="px-4 py-2 text-left font-medium">Semester</th>
            <th scope="col" className="px-3 py-2 text-right font-medium">Students</th>
            <th scope="col" className="px-3 py-2 text-left font-medium">Average SGPA</th>
            <th scope="col" className="px-4 py-2 text-left font-medium">Pass rate</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {semesters.map((s) => (
            <tr key={s.semester} className="transition-colors hover:bg-muted/40">
              <th scope="row" className="whitespace-nowrap px-4 py-2.5 text-left font-medium">
                <span className="mr-2 inline-flex h-5 min-w-7 items-center justify-center rounded-md border px-1 font-mono text-xs text-muted-foreground">S{s.semester}</span>Semester {s.semester}
              </th>
              <td className="px-3 py-2.5 text-right tabular-nums">{s.students.toLocaleString()}</td>
              <td className="px-3 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-10 font-semibold tabular-nums">{s.averageSgpa?.toFixed(2) ?? "—"}</span>
                  {s.averageSgpa !== null && <div className="h-1.5 w-20 overflow-hidden rounded-md bg-muted" aria-hidden><div className="ops-grow h-full bg-chart-3" style={{ width: `${(s.averageSgpa / 10) * 100}%` }} /></div>}
                  {e && s.averageSgpa === e.high.averageSgpa && <span className="text-xs text-chart-active">Highest</span>}
                  {e && s.averageSgpa === e.low.averageSgpa && <span className="text-xs text-chart-pending">Lowest</span>}
                </div>
              </td>
              <td className="px-4 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="w-12 font-semibold tabular-nums">{s.passRate === null ? "—" : `${s.passRate}%`}</span>
                  {s.passRate !== null && <div className="h-1.5 w-20 overflow-hidden rounded-md bg-muted" aria-hidden><div className={cn("ops-grow h-full", s.passRate === lowPass ? "bg-chart-pending" : "bg-chart-active")} style={{ width: `${s.passRate}%` }} /></div>}
                  {s.passRate !== null && s.passRate === lowPass && <span className="text-xs text-chart-pending">Lowest</span>}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
