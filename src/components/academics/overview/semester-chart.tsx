"use client";

import { Bar, CartesianGrid, Cell, ComposedChart, Line, XAxis, YAxis } from "recharts";
import { useAnimate } from "@/components/academic-operations/overview/use-animate";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";

export interface SemesterPoint {
  semester: number;
  students: number;
  averageSgpa: number | null;
  passRate: number | null;
}

const config: ChartConfig = { averageSgpa: { label: "Average SGPA", color: "var(--chart-3)" }, passRate: { label: "Pass rate", color: "var(--chart-6)" } };

/**
 * Average SGPA per semester (bars, left axis, 0-10) with the pass rate (line, right axis, %). The highest and lowest
 * semester are coloured and named. No overall reference line: the headline average is per student's latest SGPA, a
 * different base from these per-semester means.
 */
export function SemesterChart({ semesters }: { semesters: SemesterPoint[] }) {
  const animate = useAnimate();
  const withSgpa = semesters.filter((s) => s.averageSgpa !== null);
  const high = withSgpa.length > 1 ? Math.max(...withSgpa.map((s) => s.averageSgpa ?? 0)) : null;
  const low = withSgpa.length > 1 ? Math.min(...withSgpa.map((s) => s.averageSgpa ?? 0)) : null;
  const flagged = high !== null && low !== null && high !== low;
  const tone = (v: number | null) => (flagged && v === high ? "var(--chart-active)" : flagged && v === low ? "var(--chart-pending)" : "var(--chart-3)");
  const data = semesters.map((s) => ({ ...s, label: `S${s.semester}` }));

  return (
    <div className="space-y-3 p-4">
      <ChartContainer config={config} className="aspect-auto h-64 w-full" role="img" aria-label={`Average SGPA and pass rate by semester: ${semesters.map((s) => `semester ${s.semester} SGPA ${s.averageSgpa?.toFixed(2) ?? "n/a"}, pass rate ${s.passRate ?? "n/a"}%`).join("; ")}`}>
        <ComposedChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} strokeDasharray="2 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} />
          <YAxis yAxisId="sgpa" domain={[0, 10]} ticks={[0, 2.5, 5, 7.5, 10]} tickLine={false} axisLine={false} width={44} />
          <YAxis yAxisId="rate" orientation="right" domain={[0, 100]} ticks={[0, 50, 100]} tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} width={44} />
          <ChartTooltip
            cursor={{ fill: "var(--muted)", opacity: 0.4 }}
            content={({ active, payload }) => {
              const row = active ? (payload?.[0]?.payload as (typeof data)[number] | undefined) : undefined;
              if (!row) return null;
              return (
                <div className="grid min-w-44 gap-1 rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                  <div className="font-medium">Semester {row.semester}</div>
                  <div className="flex justify-between gap-3"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: tone(row.averageSgpa) }} aria-hidden />Average SGPA</span><span className="tabular-nums">{row.averageSgpa?.toFixed(2) ?? "—"}</span></div>
                  <div className="flex justify-between gap-3"><span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-2 rounded" style={{ background: "var(--chart-6)" }} aria-hidden />Pass rate</span><span className="tabular-nums">{row.passRate === null ? "—" : `${row.passRate}%`}</span></div>
                  <div className="flex justify-between gap-3 text-muted-foreground"><span>Students</span><span className="tabular-nums">{row.students}</span></div>
                  {flagged && row.averageSgpa === high && <div className="text-chart-active">Highest average SGPA</div>}
                  {flagged && row.averageSgpa === low && <div className="text-chart-pending">Lowest average SGPA</div>}
                </div>
              );
            }}
          />
          <Bar yAxisId="sgpa" dataKey="averageSgpa" radius={[3, 3, 0, 0]} maxBarSize={44} isAnimationActive={animate} animationDuration={600}>
            {data.map((d) => <Cell key={d.semester} fill={tone(d.averageSgpa)} />)}
          </Bar>
          <Line yAxisId="rate" dataKey="passRate" type="monotone" stroke="var(--chart-6)" strokeWidth={2} dot={{ r: 3, fill: "var(--chart-6)", strokeWidth: 0 }} connectNulls={false} isAnimationActive={animate} animationDuration={600} />
        </ComposedChart>
      </ChartContainer>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-3" aria-hidden />Average SGPA (left axis, out of 10)</li>
        <li className="inline-flex items-center gap-1.5"><span className="h-0.5 w-3.5 rounded bg-chart-6" aria-hidden />Pass rate (right axis, first attempts)</li>
        {flagged && <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-active" aria-hidden />Highest</li>}
        {flagged && <li className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-sm bg-chart-pending" aria-hidden />Lowest</li>}
      </ul>
    </div>
  );
}
