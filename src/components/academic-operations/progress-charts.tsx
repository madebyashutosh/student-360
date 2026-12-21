import type { OverviewData } from "@/modules/academic-operations/shared";

/** Small CSS charts for the reports. The weekly trend is the shared ActivityTrend (overview/activity-trend.tsx). */
export function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`size-2.5 rounded-sm ${className}`} aria-hidden />
      {label}
    </span>
  );
}

export function HealthSplit({ totals }: { totals: OverviewData["totals"] }) {
  const parts = [
    { label: "On track", value: totals.onTrack, className: "bg-chart-active" },
    { label: "Attention required", value: totals.attention, className: "bg-chart-pending" },
    { label: "Critical", value: totals.critical, className: "bg-chart-suspended" },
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
            <div className="absolute inset-y-0 left-0 rounded-md bg-chart-3/40" style={{ width: `${r.required ? Math.min(100, (r.scheduled / r.required) * 100) : 0}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-md bg-chart-active" style={{ width: `${r.required ? Math.min(100, (r.completed / r.required) * 100) : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}
