"use client";

import { useState, useSyncExternalStore } from "react";
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { formatShort } from "@/components/academic-operations/ops-ui";
import { ChartContainer, ChartTooltip, type ChartConfig } from "@/components/ui/chart";
import { cn } from "@/lib/utils";
import type { OverviewData } from "@/modules/academic-operations/shared";

type Mode = "lectures" | "rate";

const SERIES = [
  { key: "planned", label: "Scheduled in week", color: "var(--chart-3)", dash: "4 3" },
  { key: "completed", label: "Completed", color: "var(--chart-active)" },
  { key: "cancelled", label: "Cancelled or not conducted", color: "var(--chart-suspended)", dash: "1 3" },
] as const;
type SeriesKey = (typeof SERIES)[number]["key"];

const config: ChartConfig = Object.fromEntries([...SERIES.map((s) => [s.key, { label: s.label, color: s.color }]), ["rate", { label: "Completion rate", color: "var(--chart-active)" }]]);

const addDays = (iso: string, days: number) => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

const QUERY = "(prefers-reduced-motion: reduce)";
const subscribe = (notify: () => void) => {
  const media = window.matchMedia(QUERY);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
};
const useAnimate = () => useSyncExternalStore(subscribe, () => !window.matchMedia(QUERY).matches, () => false);

/**
 * Weekly activity from the report's own weekly counts. Weeks after today are drawn without completed/cancelled values
 * and are left out of the completion rate, so a week that has not happened yet never reads as a drop.
 */
export function ActivityTrend({ weekly, today }: { weekly: OverviewData["weekly"]; today: string }) {
  const animate = useAnimate();
  const [mode, setMode] = useState<Mode>("lectures");
  const [hidden, setHidden] = useState<Set<SeriesKey>>(new Set());

  if (weekly.length < 2) {
    return <p className="px-4 py-8 text-center text-sm text-muted-foreground">{weekly.length === 0 ? "No lecture activity is recorded for this selection yet." : "Only one week of activity exists in this selection, so no trend can be drawn."}</p>;
  }

  const data = weekly.map((w) => {
    const past = w.weekStart <= today;
    return {
      week: formatShort(w.weekStart),
      range: `${formatShort(w.weekStart)} – ${formatShort(addDays(w.weekStart, 6))}`,
      past,
      planned: w.planned,
      completed: past ? w.completed : null,
      cancelled: past ? w.cancelled : null,
      rate: past && w.planned > 0 ? Math.round((w.completed / w.planned) * 100) : null,
      rescheduled: w.rescheduled,
      extra: w.extra,
    };
  });
  const ratePoints = data.filter((d) => d.rate !== null).length;
  const toggle = (key: SeriesKey) => setHidden((prev) => { const next = new Set(prev); if (!next.delete(key)) next.add(key); return next; });
  const first = formatShort(weekly[0].weekStart);
  const last = formatShort(weekly[weekly.length - 1].weekStart);

  return (
    <div className="space-y-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Chart view" className="inline-flex rounded-md border p-0.5 text-xs">
          {([["lectures", "Weekly lectures"], ["rate", "Completion rate"]] as const).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={mode === value} onClick={() => setMode(value)} className={cn("rounded px-2.5 py-1 font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring", mode === value ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground")}>{label}</button>
          ))}
        </div>
        {mode === "lectures" && (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Series">
            {SERIES.map((s) => (
              <button key={s.key} type="button" aria-pressed={!hidden.has(s.key)} onClick={() => toggle(s.key)} className={cn("inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-xs outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring", hidden.has(s.key) ? "opacity-50" : "")}>
                <span className="h-0.5 w-3.5 rounded" style={{ background: s.color }} aria-hidden />
                {s.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <ChartContainer config={config} className="aspect-auto h-60 w-full" role="img" aria-label={mode === "lectures" ? `Weekly scheduled, completed and cancelled lectures, weeks of ${first} to ${last}` : `Weekly completion rate, weeks of ${first} to ${last}`}>
        <AreaChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} strokeDasharray="2 4" />
          <XAxis dataKey="week" tickLine={false} axisLine={false} interval="preserveStartEnd" minTickGap={24} />
          <YAxis tickLine={false} axisLine={false} allowDecimals={false} width={40} domain={mode === "rate" ? [0, 100] : [0, "auto"]} tickFormatter={mode === "rate" ? (v: number) => `${v}%` : undefined} />
          <ChartTooltip
            content={({ active, payload }) => {
              if (!active || !payload?.length) return null;
              const row = payload[0].payload as (typeof data)[number];
              const rate = row.rate !== null ? `${row.rate}% completed` : !row.past ? "Week not started" : row.planned === 0 ? "No scheduled lectures, so no completion rate" : "No completion rate";
              return (
                <div className="grid min-w-48 gap-1 rounded-lg border border-border/60 bg-popover px-2.5 py-1.5 text-xs shadow-sm">
                  <div className="font-medium">{row.range}</div>
                  {mode === "lectures" && (
                    <>
                      <Row color="var(--chart-3)" label="Scheduled in week" value={row.planned} />
                      <Row color="var(--chart-active)" label="Completed" value={row.completed} />
                      <Row color="var(--chart-suspended)" label="Cancelled or not conducted" value={row.cancelled} />
                    </>
                  )}
                  <div className={mode === "rate" ? "tabular-nums" : "border-t pt-1 tabular-nums text-muted-foreground"}>{mode === "rate" ? <>{rate}<div className="text-muted-foreground">{row.completed ?? 0} of {row.planned} scheduled completed</div></> : rate}</div>
                  <div className="text-muted-foreground">{row.rescheduled} rescheduled · {row.extra} extra</div>
                </div>
              );
            }}
          />
          {mode === "rate" ? (
            <Area dataKey="rate" type="monotone" stroke="var(--chart-active)" strokeWidth={2} fill="var(--chart-active)" fillOpacity={0.15} connectNulls={false} isAnimationActive={animate} animationDuration={600} />
          ) : (
            SERIES.filter((s) => !hidden.has(s.key)).map((s) => (
              <Area key={s.key} dataKey={s.key} type="monotone" stroke={s.color} strokeWidth={2} strokeDasharray={"dash" in s ? s.dash : undefined} fill={s.color} fillOpacity={s.key === "completed" ? 0.15 : 0} connectNulls={false} isAnimationActive={animate} animationDuration={600} />
            ))
          )}
        </AreaChart>
      </ChartContainer>

      <p className="text-xs text-muted-foreground">
        Weeks of {first} to {last} for the selected lecture plans. Cancelled and not-conducted lectures are counted together. Weeks that have not started show scheduled lectures only.
        {mode === "rate" && ratePoints < 2 ? " Too few completed weeks to show a rate trend yet." : ""}
      </p>

      <div className="sr-only"><table>
        <caption>Weekly lecture activity</caption>
        <thead><tr><th>Week</th><th>Scheduled</th><th>Completed</th><th>Cancelled or not conducted</th><th>Completion rate</th></tr></thead>
        <tbody>{data.map((d) => <tr key={d.week}><td>{d.range}</td><td>{d.planned}</td><td>{d.completed ?? "n/a"}</td><td>{d.cancelled ?? "n/a"}</td><td>{d.rate === null ? "n/a" : `${d.rate}%`}</td></tr>)}</tbody>
      </table></div>
    </div>
  );
}

function Row({ color, label, value }: { color: string; label: string; value: number | null }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-sm" style={{ background: color }} aria-hidden />{label}</span>
      <span className="tabular-nums">{value ?? "—"}</span>
    </div>
  );
}
