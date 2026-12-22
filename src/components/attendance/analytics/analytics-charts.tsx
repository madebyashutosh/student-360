"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import type { TrendPoint } from "@/modules/attendance";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function label(period: string, by: "week" | "month"): string {
  if (by === "month") return `${MONTHS[Number(period.slice(5, 7)) - 1]} ${period.slice(2, 4)}`;
  return `${Number(period.slice(8, 10))} ${MONTHS[Number(period.slice(5, 7)) - 1]}`;
}

const trendConfig: ChartConfig = { percent: { label: "Attendance", color: "var(--chart-3)" } };
const barConfig: ChartConfig = { count: { label: "Students", color: "var(--chart-3)" } };

/** Attendance percentage over time, weekly or monthly. A gap means no attendance was submitted in that period. */
export function TrendChart({ weekly, monthly }: { weekly: TrendPoint[]; monthly: TrendPoint[] }) {
  const [by, setBy] = useState<"week" | "month">("week");
  const points = (by === "week" ? weekly : monthly).map((p) => ({ ...p, label: label(p.period, by) }));
  return (
    <div className="space-y-2 p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Attendance trend</h3>
        <div role="group" aria-label="Trend period" className="flex gap-1">
          <Button type="button" size="sm" variant={by === "week" ? "secondary" : "ghost"} aria-pressed={by === "week"} onClick={() => setBy("week")}>Weekly</Button>
          <Button type="button" size="sm" variant={by === "month" ? "secondary" : "ghost"} aria-pressed={by === "month"} onClick={() => setBy("month")}>Monthly</Button>
        </div>
      </div>
      <ChartContainer config={trendConfig} className="aspect-auto h-56 w-full" role="img" aria-label={`Attendance by ${by}: ${points.map((p) => `${p.label} ${p.percent ?? "no data"}%`).join("; ")}`}>
        <LineChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} strokeDasharray="2 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} minTickGap={16} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v: number) => `${v}%`} tickLine={false} axisLine={false} width={44} />
          <ChartTooltip
            content={({ active, payload }) => {
              const p = active ? (payload?.[0]?.payload as (typeof points)[number] | undefined) : undefined;
              if (!p) return null;
              return (
                <div className="grid min-w-40 gap-1 rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                  <div className="font-medium">{by === "week" ? `Week of ${p.label}` : p.label}</div>
                  <div className="flex justify-between gap-3"><span>Attendance</span><span className="tabular-nums">{p.percent === null ? "—" : `${p.percent}%`}</span></div>
                  <div className="flex justify-between gap-3 text-muted-foreground"><span>Classes</span><span className="tabular-nums">{p.sessions}</span></div>
                </div>
              );
            }}
          />
          <Line dataKey="percent" type="monotone" stroke="var(--chart-3)" strokeWidth={2} dot={{ r: 3, fill: "var(--chart-3)", strokeWidth: 0 }} connectNulls={false} />
        </LineChart>
      </ChartContainer>
    </div>
  );
}

/** How many students fall in each overall-attendance band. */
export function DistributionChart({ buckets }: { buckets: { label: string; count: number }[] }) {
  return (
    <div className="space-y-2 p-4">
      <h3 className="text-sm font-semibold">Student distribution</h3>
      <ChartContainer config={barConfig} className="aspect-auto h-56 w-full" role="img" aria-label={`Students by attendance band: ${buckets.map((b) => `${b.label} ${b.count}`).join("; ")}`}>
        <BarChart data={buckets} margin={{ top: 8, right: 8, bottom: 0, left: -16 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} strokeDasharray="2 4" />
          <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} fontSize={11} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} />
          <ChartTooltip cursor={{ fill: "var(--muted)", opacity: 0.4 }} content={({ active, payload }) => (active && payload?.[0] ? <div className="rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm"><span className="font-medium">{String(payload[0].payload.label)}</span>: <span className="tabular-nums">{String(payload[0].value)} students</span></div> : null)} />
          <Bar dataKey="count" fill="var(--chart-3)" radius={[3, 3, 0, 0]} maxBarSize={48} />
        </BarChart>
      </ChartContainer>
    </div>
  );
}
