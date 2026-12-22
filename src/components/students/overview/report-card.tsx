import Link from "next/link";
import type { StudentAcademicRecord, SemesterBlock } from "@/modules/academics/shared";
import { STANDING_LABELS } from "@/modules/academics/shared";
import type { StudentAttendanceRecord } from "@/modules/attendance/shared";
import { cn } from "@/lib/utils";
import { HelpHint } from "@/components/shared/help-hint";
import { CountUp } from "./count-up";

const f2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));
const TH = "px-2 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase";

/** Result of a semester from its own results: "All passed", or how many papers were not passed. */
function semesterResult(s: SemesterBlock): string {
  const failed = s.results.filter((r) => r.outcome === "FAIL").length;
  return failed === 0 ? "All passed" : `${failed} not passed`;
}

/** CGPA first and largest; the rest are plain figures with captions on one row, then how they are calculated. */
export function AcademicSummary({ record, id }: { record: StudentAcademicRecord; id: string }) {
  const o = record.overview;
  const earned = record.semesters.reduce((n, s) => n + s.creditsEarned, 0);
  const registered = record.semesters.reduce((n, s) => n + s.credits, 0);
  const withSgpa = [...record.semesters].filter((s) => s.sgpa !== null).sort((a, b) => a.semester - b.semester);
  const [prev, last] = withSgpa.slice(-2);
  const delta = prev && last && prev.sgpa !== null && last.sgpa !== null ? last.sgpa - prev.sgpa : null;
  return (
    <div className="space-y-3 border-b pb-5">
      <div className="flex flex-wrap items-end gap-x-12 gap-y-5">
        <div>
          <p className="text-6xl leading-none font-bold tracking-tight tabular-nums">{o.cgpa === null ? "—" : <CountUp id={`cgpa-${id}`} value={o.cgpa} decimals={2} />}</p>
          <p className="mt-2 text-xs text-muted-foreground">Cumulative GPA, out of {o.maxGradePoint}</p>
        </div>
        <dl className="grid grid-cols-2 gap-x-10 gap-y-4 sm:grid-cols-4">
          <div>
            <dd className="text-2xl leading-none font-semibold tabular-nums">{f2(o.latestSgpa)}</dd>
            <dt className="mt-1.5 text-xs text-muted-foreground">Latest SGPA{delta !== null && prev && <span className="tabular-nums"> · {delta >= 0 ? "+" : "−"}{Math.abs(delta).toFixed(2)} from semester {prev.semester}</span>}</dt>
          </div>
          <div><dd className="text-2xl leading-none font-semibold tabular-nums">{earned}<span className="text-sm font-normal text-muted-foreground"> / {registered}</span></dd><dt className="mt-1.5 text-xs text-muted-foreground">Credits earned</dt></div>
          <div><dd className="text-2xl leading-none font-semibold tabular-nums">{o.semestersCompleted}</dd><dt className="mt-1.5 text-xs text-muted-foreground">Semesters completed</dt></div>
          <div><dd className={cn("text-2xl leading-none font-semibold tabular-nums", o.activeBacklogs > 0 && "text-warning")}>{o.activeBacklogs}</dd><dt className="mt-1.5 text-xs text-muted-foreground">Active backlogs</dt></div>
        </dl>
      </div>
      <p className="text-xs text-muted-foreground">
        <span className={cn("font-medium", o.standing === "GOOD" ? "text-foreground" : "text-warning")}>{STANDING_LABELS[o.standing]}.</span>{" "}
        Based on published results only. CGPA is credit-weighted using the institution&apos;s grading policy ({o.policy.attemptPolicy === "BEST" ? "best attempt" : "latest attempt"} counts).{" "}
        <HelpHint to="academicsCalculations" label="How these are calculated" />
      </p>
    </div>
  );
}

/** SGPA (solid) and CGPA (dashed) by semester, one chart, labelled axes. Omitted below three semesters. */
export function SgpaChart({ record }: { record: StudentAcademicRecord }) {
  const pts = record.progression.filter((p): p is { semester: number; sgpa: number; cgpa: number | null; activeBacklogs: number } => p.sgpa !== null);
  if (pts.length < 3) return null;
  const values = pts.flatMap((p) => (p.cgpa === null ? [p.sgpa] : [p.sgpa, p.cgpa]));
  const hi = Math.ceil(Math.max(...values));
  const lo = Math.max(0, Math.floor(Math.min(...values)) - 1);
  const x = (i: number) => 7 + (i / (pts.length - 1)) * 86;
  const y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 100;
  const path = (get: (p: (typeof pts)[number]) => number | null) => pts.flatMap((p, i) => { const v = get(p); return v === null ? [] : [`${i === 0 ? "M" : "L"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`]; }).join(" ");
  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-x-4 text-xs text-muted-foreground">
        <span className="font-medium tracking-wide uppercase">Progression</span>
        <span className="flex gap-3"><span><span aria-hidden className="mr-1 inline-block h-0.5 w-4 bg-[var(--chart-3)] align-middle" />SGPA</span><span><span aria-hidden className="mr-1 inline-block w-4 border-t-2 border-dashed border-muted-foreground align-middle" />CGPA</span></span>
      </figcaption>
      <div className="mt-5 grid grid-cols-[1.5rem_minmax(0,1fr)] grid-rows-[7rem_1.25rem] gap-x-2">
        <div className="relative text-[11px] text-muted-foreground tabular-nums" aria-hidden>
          <span className="absolute top-0 right-0 -translate-y-1/2">{hi}</span>
          <span className="absolute right-0 bottom-0 translate-y-1/2">{lo}</span>
        </div>
        <div role="img" aria-label={`SGPA and CGPA by semester. ${pts.map((p) => `semester ${p.semester}: SGPA ${p.sgpa.toFixed(2)}${p.cgpa === null ? "" : `, CGPA ${p.cgpa.toFixed(2)}`}`).join("; ")}`} className="relative border-b border-l">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden className="absolute inset-0 size-full overflow-visible">
            <path d={path((p) => p.cgpa)} fill="none" stroke="var(--muted-foreground)" strokeWidth="1.25" strokeDasharray="4 3" vectorEffect="non-scaling-stroke" />
            <path d={path((p) => p.sgpa)} fill="none" stroke="var(--chart-3)" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} className="ops-draw" />
          </svg>
          {pts.map((p, i) => (
            <span key={p.semester} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(i)}%`, top: `${y(p.sgpa)}%` }}>
              <span className="block size-1.5 rounded-full bg-[var(--chart-3)]" />
              <span className={cn("absolute left-1/2 -translate-x-1/2 text-[11px] font-medium tabular-nums", y(p.sgpa) < 25 ? "top-2" : "-top-4")}>{p.sgpa.toFixed(2)}</span>
            </span>
          ))}
        </div>
        <span />
        <div className="relative text-[11px] text-muted-foreground" aria-hidden>
          {pts.map((p, i) => <span key={p.semester} className="absolute top-1 -translate-x-1/2" style={{ left: `${x(i)}%` }}>S{p.semester}</span>)}
        </div>
      </div>
    </figure>
  );
}

/** The transcript: one row per semester with aligned figures. Each semester links to its subject results. */
export function TranscriptTable({ record, href, selected }: { record: StudentAcademicRecord; href: (semester: number) => string; selected: number | null }) {
  const rows = [...record.semesters].sort((a, b) => b.semester - a.semester);
  const latest = rows[0]?.semester;
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Semester-wise results</caption>
      <thead>
        <tr className="border-y text-left">
          <th scope="col" className={TH}>Semester</th>
          <th scope="col" className={cn(TH, "hidden sm:table-cell")}>Academic year</th>
          <th scope="col" className={cn(TH, "text-right")}>SGPA</th>
          <th scope="col" className={cn(TH, "text-right")}>Credits</th>
          <th scope="col" className={cn(TH, "text-right")}>Backlogs</th>
          <th scope="col" className={cn(TH, "hidden md:table-cell")}>Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => {
          const on = s.semester === selected;
          return (
            <tr key={s.semester} aria-current={on ? "true" : undefined} className={cn("border-b last:border-b-0", s.semester === latest && "bg-muted/40", on && "bg-informational/[0.07]")}>
              <th scope="row" className="px-2 py-2 text-left font-medium whitespace-nowrap">
                <Link href={href(s.semester)} className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">Semester {s.semester}</Link>
                {s.semester === latest && <span className="ml-2 text-[11px] font-normal text-muted-foreground">Latest</span>}
                <span className="block text-xs font-normal text-muted-foreground sm:hidden">{s.academicYear ?? "Year not recorded"}</span>
              </th>
              <td className="hidden px-2 py-2 text-muted-foreground sm:table-cell">{s.academicYear ?? "—"}</td>
              <td className="px-2 py-2 text-right font-semibold tabular-nums">{f2(s.sgpa)}</td>
              <td className="px-2 py-2 text-right tabular-nums">{s.creditsEarned}<span className="text-muted-foreground"> / {s.credits}</span></td>
              <td className={cn("px-2 py-2 text-right tabular-nums", s.backlogs > 0 ? "font-medium text-warning" : "text-muted-foreground")}>{s.backlogs}</td>
              <td className={cn("hidden px-2 py-2 md:table-cell", s.results.some((r) => r.outcome === "FAIL") ? "text-warning" : "text-muted-foreground")}>{semesterResult(s)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Just the essentials of attendance, in prose and figures. The Attendance records section has the rest. */
export function AttendanceBrief({ record, href }: { record: StudentAttendanceRecord; href: string | null }) {
  const semesters = record.semesters.filter((s) => s.conducted > 0).sort((a, b) => b.semester - a.semester);
  if (semesters.length === 0) return <p className="text-sm text-muted-foreground">No sessions have been recorded yet.</p>;
  const attended = semesters.reduce((n, s) => n + s.attended, 0);
  const conducted = semesters.reduce((n, s) => n + s.conducted, 0);
  const latest = semesters[0];
  const below = latest.subjects.filter((s) => s.status === "BELOW_THRESHOLD");
  return (
    <div className="space-y-3">
      <dl className="grid grid-cols-2 gap-x-10 gap-y-3 sm:grid-cols-3">
        <div><dd className="text-2xl leading-none font-semibold tabular-nums"><CountUp id={`att-${record.student.id}`} value={(attended / conducted) * 100} decimals={1} />%</dd><dt className="mt-1.5 text-xs text-muted-foreground">Overall attendance</dt></div>
        <div><dd className="text-2xl leading-none font-semibold tabular-nums">{attended}<span className="text-sm font-normal text-muted-foreground"> / {conducted}</span></dd><dt className="mt-1.5 text-xs text-muted-foreground">Sessions attended</dt></div>
        <div className="col-span-2 sm:col-span-1"><dd className="text-2xl leading-none font-semibold tabular-nums">{latest.percent === null ? "—" : `${latest.percent.toFixed(1)}%`}</dd><dt className="mt-1.5 text-xs text-muted-foreground">Semester {latest.semester}{latest.threshold !== null ? `, required ${latest.threshold}%` : ""}</dt></div>
      </dl>
      {below.length > 0 ? (
        <p className="text-sm"><span className="font-medium text-warning">Below the required level in semester {latest.semester}:</span> {below.map((s) => `${s.subjectCode} ${s.subjectName} (${s.percent?.toFixed(0)}%)`).join("; ")}.</p>
      ) : (
        <p className="text-sm text-muted-foreground">{latest.subjects.some((s) => s.status === "ELIGIBLE") ? `No subject is below the required level in semester ${latest.semester}.` : `No required level is configured to evaluate semester ${latest.semester} against.`}</p>
      )}
      <p className="text-xs text-muted-foreground">Sessions attended ÷ sessions conducted.{href && <> <Link href={href} className="font-medium text-informational hover:underline">Open the attendance records</Link></>}</p>
    </div>
  );
}
