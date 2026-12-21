"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Area, AreaChart, CartesianGrid, Cell, Pie, PieChart, XAxis, YAxis } from "recharts";
import { useAnimate } from "@/components/academic-operations/overview/use-animate";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { cn } from "@/lib/utils";

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  /** Any CSS colour, normally a theme variable such as `var(--success)`. */
  color: string;
  href?: string;
}

function percent(value: number, base: number) {
  if (base <= 0) return "0%";
  const pct = (value / base) * 100;
  return `${pct < 10 && pct > 0 ? pct.toFixed(1) : Math.round(pct)}%`;
}

interface DonutProps {
  slices: DonutSlice[];
  centerValue: number;
  centerLabel: string;
  /** Denominator for percentages; defaults to the sum of slices. */
  percentBase?: number;
  label: string;
  emptyText: string;
  /** Legend shows count and percentage per row, in a scrollable list. */
  detailedLegend?: boolean;
}

export function DonutChart({ slices, centerValue, centerLabel, percentBase, label, emptyText, detailedLegend }: DonutProps) {
  const router = useRouter();
  const animate = useAnimate();
  const sum = slices.reduce((n, s) => n + s.value, 0);
  const base = percentBase ?? sum;
  const config: ChartConfig = Object.fromEntries(slices.map((s) => [s.key, { label: s.label, color: s.color }]));
  const drawn = slices.filter((s) => s.value > 0);

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative size-44 shrink-0">
        {sum === 0 ? (
          <div className="flex size-full items-center justify-center rounded-full border-[12px] border-muted/60" role="img" aria-label={emptyText}>
            <span className="px-4 text-center text-xs text-muted-foreground">{emptyText}</span>
          </div>
        ) : (
          <>
            <ChartContainer config={config} className="aspect-square size-full" role="img" aria-label={label}>
              <PieChart>
                <ChartTooltip
                  content={({ active, payload }) => {
                    const item = active ? payload?.[0]?.payload : undefined;
                    if (!item) return null;
                    return (
                      <div className="grid min-w-32 gap-1 rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                        <div className="flex items-center gap-2 font-medium">
                          <span className="size-2 rounded-full" style={{ background: item.color }} aria-hidden />
                          {item.label}
                        </div>
                        <div className="tabular-nums text-muted-foreground">
                          {item.value.toLocaleString()} · {percent(item.value, base)}
                        </div>
                      </div>
                    );
                  }}
                />
                <Pie
                  data={drawn}
                  dataKey="value"
                  nameKey="label"
                  innerRadius="74%"
                  outerRadius="98%"
                  paddingAngle={drawn.length > 1 ? 2 : 0}
                  cornerRadius={drawn.length > 1 ? 3 : 0}
                  stroke="none"
                  isAnimationActive={animate}
                  animationDuration={600}
                  onClick={(d) => {
                    const href = (d as { payload?: DonutSlice }).payload?.href;
                    if (href) router.push(href);
                  }}
                >
                  {drawn.map((s) => (
                    <Cell key={s.key} fill={s.color} className={cn("outline-none transition-opacity hover:opacity-80", s.href && "cursor-pointer")} />
                  ))}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              <span className="text-2xl font-semibold tabular-nums leading-none tracking-tight">{centerValue.toLocaleString()}</span>
              <span className="mt-1 text-xs text-muted-foreground">{centerLabel}</span>
            </div>
          </>
        )}
      </div>
      <ul className={cn("w-full min-w-0 flex-1 space-y-0.5 text-sm", detailedLegend && "max-h-72 overflow-y-auto pr-1")} aria-label={`${label} legend`}>
        {slices.map((s) => {
          const row = (
            <>
              <span className="size-2 shrink-0 rounded-full" style={{ background: s.color }} aria-hidden />
              <span className="min-w-0 flex-1 truncate text-foreground/85">{s.label}</span>
              <span className="text-xs tabular-nums text-muted-foreground">{s.value.toLocaleString()}</span>
              {detailedLegend && <span className="w-10 text-right text-xs tabular-nums text-muted-foreground">{percent(s.value, base)}</span>}
            </>
          );
          const cls = "flex items-center gap-2 rounded-md px-1.5 py-1";
          return (
            <li key={s.key} className={cn(s.value === 0 && "text-muted-foreground")}>
              {s.href ? (
                <Link href={s.href} className={cn(cls, "outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring")}>{row}</Link>
              ) : (
                <div className={cls}>{row}</div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function TrendChart({ data }: { data: { label: string; count: number }[] }) {
  const animate = useAnimate();
  const config: ChartConfig = { count: { label: "New accounts", color: "var(--chart-3)" } };
  return (
    <ChartContainer config={config} className="h-56 w-full" role="img" aria-label="New accounts created per month">
      <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 20, left: 4 }}>
        <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} strokeDasharray="2 4" />
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: "var(--border)", strokeOpacity: 0.6 }} tickMargin={8} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} label={{ value: "Month", position: "insideBottom", offset: -14, fill: "var(--muted-foreground)", fontSize: 11 }} />
        <YAxis allowDecimals={false} tickLine={false} axisLine={false} width={44} tick={{ fill: "var(--muted-foreground)", fontSize: 11 }} label={{ value: "New accounts", angle: -90, position: "insideLeft", offset: 6, fill: "var(--muted-foreground)", fontSize: 11, style: { textAnchor: "middle" } }} />
        <ChartTooltip
          cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
          content={({ active, payload, label }) => {
            if (!active || !payload?.length) return null;
            const n = Number(payload[0].value);
            return (
              <div className="grid gap-0.5 rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                <span className="font-medium">{label}</span>
                <span className="tabular-nums text-muted-foreground">{n.toLocaleString()} new {n === 1 ? "account" : "accounts"}</span>
              </div>
            );
          }}
        />
        <Area dataKey="count" type="monotone" stroke="var(--color-count)" strokeWidth={1.75} fill="var(--color-count)" fillOpacity={0.1} dot={{ r: 2.5, fill: "var(--color-count)", strokeWidth: 0 }} activeDot={{ r: 4, fill: "var(--color-count)", stroke: "var(--card)", strokeWidth: 2 }} isAnimationActive={animate} animationDuration={600} />
      </AreaChart>
    </ChartContainer>
  );
}
