import type { OverviewData } from "@/modules/academic-operations/shared";
import { formatShort } from "./ops-ui";

/** Required vs completed per subject as stacked CSS bars, plus weekly SVG trend and health split. No chart library. */
export function RequiredVsCompleted({ subjects }: { subjects: OverviewData["subjects"] }) {
  const max = Math.max(1, ...subjects.map((s) => Math.max(s.progress.total.required, s.progress.total.scheduled)));
  return (
    <ul className="space-y-3 p-4">
      {subjects.map((s) => {
        const t = s.progress.total;
        return (
          <li key={s.planId} className="grid grid-cols-[minmax(0,12rem)_1fr_auto] items-center gap-3 text-sm">
            <span className="truncate" title={`${s.subjectName} · ${s.sectionName}`}>
              <span className="font-mono text-xs">{s.subjectCode}</span> {s.sectionName}
            </span>
            <div className="space-y-0.5" role="img" aria-label={`${s.subjectCode}: ${t.completed} completed, ${t.scheduled} scheduled, ${t.required} required`}>
              <div className="relative h-3 rounded-md bg-muted" style={{ width: `${(t.required / max) * 100}%` }}>
                <div className="absolute inset-y-0 left-0 rounded-md bg-informational/40" style={{ width: `${t.required ? Math.min(100, (t.scheduled / t.required) * 100) : 0}%` }} />
                <div className="absolute inset-y-0 left-0 rounded-md bg-success" style={{ width: `${t.required ? Math.min(100, (t.completed / t.required) * 100) : 0}%` }} />
              </div>
            </div>
            <span className="text-xs text-muted-foreground tabular-nums">{t.completed} / {t.required}</span>
          </li>
        );
      })}
      <li className="flex flex-wrap gap-4 pt-1 text-xs text-muted-foreground">
        <Legend className="bg-success" label="Completed" />
        <Legend className="bg-informational/40" label="Scheduled" />
        <Legend className="bg-muted" label="Required" />
      </li>
    </ul>
  );
}

export function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2.5 rounded-sm ${className}`} aria-hidden />
      {label}
    </span>
  );
}

export function WeeklyTrend({ weekly }: { weekly: OverviewData["weekly"] }) {
  if (weekly.length === 0) return null;
  const w = 720;
  const h = 180;
  const pad = { l: 28, r: 8, t: 8, b: 22 };
  const max = Math.max(1, ...weekly.flatMap((p) => [p.planned, p.completed + p.extra]));
  const band = (w - pad.l - pad.r) / weekly.length;
  const y = (v: number) => pad.t + (h - pad.t - pad.b) * (1 - v / max);
  const step = Math.ceil(weekly.length / 10);
  const completedLine = weekly.map((p, i) => `${pad.l + band * i + band / 2},${y(p.completed)}`).join(" ");
  return (
    <div className="space-y-2 p-4">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-auto w-full" role="img" aria-label="Planned and completed lectures per week">
        {[0, 0.5, 1].map((f) => (
          <g key={f}>
            <line x1={pad.l} x2={w - pad.r} y1={y(max * f)} y2={y(max * f)} className="stroke-border" strokeWidth={1} />
            <text x={pad.l - 4} y={y(max * f) + 3} textAnchor="end" className="fill-muted-foreground text-[9px]">{Math.round(max * f)}</text>
          </g>
        ))}
        {weekly.map((p, i) => (
          <g key={p.weekStart}>
            <rect x={pad.l + band * i + band * 0.2} width={band * 0.6} y={y(p.planned)} height={Math.max(0, h - pad.b - y(p.planned))} className="fill-muted-foreground/30">
              <title>{`Week of ${formatShort(p.weekStart)}: ${p.planned} planned, ${p.completed} completed, ${p.cancelled} cancelled, ${p.rescheduled} rescheduled, ${p.extra} extra`}</title>
            </rect>
            {i % step === 0 && (
              <text x={pad.l + band * i + band / 2} y={h - 6} textAnchor="middle" className="fill-muted-foreground text-[9px]">{formatShort(p.weekStart)}</text>
            )}
          </g>
        ))}
        <polyline points={completedLine} fill="none" className="stroke-success" strokeWidth={2} />
        {weekly.map((p, i) => (
          <circle key={p.weekStart} cx={pad.l + band * i + band / 2} cy={y(p.completed)} r={2.5} className="fill-success" />
        ))}
      </svg>
      <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
        <Legend className="bg-muted-foreground/30" label="Planned in week" />
        <Legend className="bg-success" label="Completed in week" />
      </div>
    </div>
  );
}

export function HealthSplit({ totals }: { totals: OverviewData["totals"] }) {
  const parts = [
    { label: "On track", value: totals.onTrack, className: "bg-success" },
    { label: "Attention required", value: totals.attention, className: "bg-warning" },
    { label: "Critical", value: totals.critical, className: "bg-destructive" },
  ];
  const sum = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div className="space-y-3 p-4">
      <div className="flex h-3 overflow-hidden rounded-md bg-muted" role="img" aria-label="Subject schedule pace distribution">
        {parts.map((p) => (
          <div key={p.label} className={p.className} style={{ width: `${sum ? (p.value / sum) * 100 : 0}%` }} />
        ))}
      </div>
      <ul className="space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2">
            <Legend className={p.className} label={p.label} />
            <span className="tabular-nums">{p.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Theory and practical completion side by side for the filtered students. */
export function TypeSplit({ subjects }: { subjects: OverviewData["subjects"] }) {
  const sum = (pick: "theory" | "practical") =>
    subjects.reduce((a, s) => ({ required: a.required + s.progress[pick].required, completed: a.completed + s.progress[pick].completed, scheduled: a.scheduled + s.progress[pick].scheduled }), { required: 0, completed: 0, scheduled: 0 });
  const rows = [
    { label: "Theory", ...sum("theory") },
    { label: "Practical", ...sum("practical") },
  ];
  return (
    <div className="space-y-4 p-4">
      {rows.map((r) => (
        <div key={r.label} className="space-y-1">
          <div className="flex justify-between text-sm">
            <span>{r.label}</span>
            <span className="tabular-nums text-muted-foreground">{r.completed} / {r.required} completed · {r.scheduled} scheduled</span>
          </div>
          <div className="relative h-3 rounded-md bg-muted" role="img" aria-label={`${r.label}: ${r.completed} of ${r.required} completed`}>
            <div className="absolute inset-y-0 left-0 rounded-md bg-informational/40" style={{ width: `${r.required ? Math.min(100, (r.scheduled / r.required) * 100) : 0}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-md bg-success" style={{ width: `${r.required ? Math.min(100, (r.completed / r.required) * 100) : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
