"use client";

import { ChevronRight } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/lib/utils";

export interface TranscriptResult {
  id: string;
  code: string;
  name: string;
  credits: number;
  marks: string;
  grade: string;
  points: number;
  passed: boolean;
  examination: string;
  attempt: number;
}

export interface TranscriptSemester {
  semester: number;
  academicYear: string | null;
  sgpa: number | null;
  /** Change from the previous semester's SGPA, when both exist. */
  change: number | null;
  credits: number;
  creditsEarned: number;
  backlogs: number;
  notPassed: number;
  results: TranscriptResult[];
}

const TH = "px-2 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase";
const f2 = (v: number | null) => (v === null ? "—" : v.toFixed(2));

function Subjects({ rows }: { rows: TranscriptResult[] }) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left">
          <th scope="col" className={TH}>Subject</th>
          <th scope="col" className={cn(TH, "hidden text-right sm:table-cell")}>Credits</th>
          <th scope="col" className={cn(TH, "hidden text-right md:table-cell")}>Marks</th>
          <th scope="col" className={cn(TH, "text-right")}>Grade</th>
          <th scope="col" className={cn(TH, "hidden text-right sm:table-cell")}>Grade points</th>
          <th scope="col" className={cn(TH, "text-right")}>Result</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id} className="border-t">
            <th scope="row" className="px-2 py-1.5 text-left font-normal">
              <span className="mr-2 font-mono text-xs text-muted-foreground">{r.code}</span>{r.name}
              <span className="block text-xs text-muted-foreground">{r.examination}{r.attempt > 1 ? ` · attempt ${r.attempt}` : ""}</span>
            </th>
            <td className="hidden px-2 py-1.5 text-right tabular-nums sm:table-cell">{r.credits}</td>
            <td className="hidden px-2 py-1.5 text-right text-muted-foreground tabular-nums md:table-cell">{r.marks}</td>
            <td className="px-2 py-1.5 text-right font-semibold">{r.grade}</td>
            <td className="hidden px-2 py-1.5 text-right tabular-nums sm:table-cell">{r.points}</td>
            <td className={cn("px-2 py-1.5 text-right text-xs", r.passed ? "text-muted-foreground" : "font-medium text-warning")}>{r.passed ? "Pass" : "Not passed"}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/**
 * The semester transcript. Each row opens to that semester's subject results; the latest (or the one named in the link)
 * starts open, so the first view is short.
 */
export function Transcript({ semesters, initiallyOpen }: { semesters: TranscriptSemester[]; initiallyOpen: number | null }) {
  const [open, setOpen] = useState<Set<number>>(() => new Set(initiallyOpen === null ? [] : [initiallyOpen]));
  const uid = useId();
  const latest = semesters[0]?.semester;
  const toggle = (n: number) => setOpen((prev) => { const next = new Set(prev); if (next.has(n)) next.delete(n); else next.add(n); return next; });
  return (
    <table className="w-full text-sm">
      <caption className="sr-only">Semester-wise results. Select a semester to show its subjects.</caption>
      <thead>
        <tr className="border-y text-left">
          <th scope="col" className={TH}>Semester</th>
          <th scope="col" className={cn(TH, "hidden sm:table-cell")}>Academic year</th>
          <th scope="col" className={cn(TH, "text-right")}>SGPA</th>
          <th scope="col" className={cn(TH, "hidden text-right lg:table-cell")}>Change</th>
          <th scope="col" className={cn(TH, "text-right")}>Credits</th>
          <th scope="col" className={cn(TH, "text-right")}>Backlogs</th>
          <th scope="col" className={cn(TH, "hidden md:table-cell")}>Result</th>
        </tr>
      </thead>
      {semesters.map((s) => {
        const isOpen = open.has(s.semester);
        const panel = `${uid}-${s.semester}`;
        return (
          <tbody key={s.semester} className="border-b last:border-b-0">
            <tr className={cn(s.semester === latest && "bg-muted/40")}>
              <th scope="row" className="px-2 py-2 text-left font-medium whitespace-nowrap">
                <button type="button" aria-expanded={isOpen} aria-controls={panel} onClick={() => toggle(s.semester)} className="-ml-1 inline-flex items-center gap-1 rounded-sm px-1 py-0.5 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                  <ChevronRight aria-hidden className={cn("size-4 text-muted-foreground transition-transform motion-reduce:transition-none", isOpen && "rotate-90")} />
                  Semester {s.semester}
                </button>
                {s.semester === latest && <span className="ml-1 text-[11px] font-normal text-muted-foreground">Latest</span>}
                <span className="block pl-5 text-xs font-normal text-muted-foreground sm:hidden">{s.academicYear ?? "Year not recorded"}</span>
              </th>
              <td className="hidden px-2 py-2 text-muted-foreground sm:table-cell">{s.academicYear ?? "—"}</td>
              <td className="px-2 py-2 text-right font-semibold tabular-nums">{f2(s.sgpa)}</td>
              <td className="hidden px-2 py-2 text-right text-muted-foreground tabular-nums lg:table-cell">{s.change === null ? "—" : `${s.change >= 0 ? "+" : "−"}${Math.abs(s.change).toFixed(2)}`}</td>
              <td className="px-2 py-2 text-right tabular-nums">{s.creditsEarned}<span className="text-muted-foreground"> / {s.credits}</span></td>
              <td className={cn("px-2 py-2 text-right tabular-nums", s.backlogs > 0 ? "font-medium text-warning" : "text-muted-foreground")}>{s.backlogs}</td>
              <td className={cn("hidden px-2 py-2 md:table-cell", s.notPassed > 0 ? "text-warning" : "text-muted-foreground")}>{s.notPassed === 0 ? "All passed" : `${s.notPassed} not passed`}</td>
            </tr>
            {isOpen && (
              <tr id={panel}>
                <td colSpan={7} className="px-2 pb-3">
                  <Subjects rows={s.results} />
                </td>
              </tr>
            )}
          </tbody>
        );
      })}
    </table>
  );
}

