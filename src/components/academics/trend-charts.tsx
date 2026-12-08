import type { ProgressionPoint } from "@/modules/academics/shared";

interface Series {
  label: string;
  color: string;
  values: (number | null)[];
}

const W = 360;
const H = 160;
const PAD = { top: 12, right: 12, bottom: 24, left: 28 };

function scale(i: number, count: number) {
  return count === 1 ? W / 2 : PAD.left + (i * (W - PAD.left - PAD.right)) / (count - 1);
}

/** Minimal SVG line chart. Colours are semantic tokens so it follows the active theme. */
export function LineChart({ labels, series, max, title, format = (n: number) => n.toFixed(2) }: { labels: string[]; series: Series[]; max: number; title: string; format?: (n: number) => string }) {
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  const ticks = [0, max / 2, max];
  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="w-full">
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
            <text x={PAD.left - 4} y={y(t) + 3} textAnchor="end" className="fill-muted-foreground text-[9px]">{t}</text>
          </g>
        ))}
        {labels.map((l, i) => (
          <text key={`${l}-${i}`} x={scale(i, labels.length)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[9px]">{l}</text>
        ))}
        {series.map((s) => {
          const points = s.values.flatMap((v, i) => (v === null ? [] : [{ x: scale(i, labels.length), y: y(v), v }]));
          return (
            <g key={s.label} className={s.color}>
              {points.length > 1 && <polyline points={points.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={2} />}
              {points.map((p) => (
                <circle key={p.x} cx={p.x} cy={p.y} r={3} fill="currentColor">
                  <title>{`${s.label}: ${format(p.v)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className={`inline-block h-0.5 w-3 bg-current ${s.color}`} aria-hidden />
            {s.label}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** Minimal SVG bar chart with value labels. */
export function BarChart({ items, max, title, color = "text-informational" }: { items: { label: string; value: number | null }[]; max: number; title: string; color?: string }) {
  const slot = (W - PAD.left - PAD.right) / Math.max(items.length, 1);
  const barW = Math.min(28, slot * 0.6);
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className="w-full">
      <line x1={PAD.left} x2={W - PAD.right} y1={y(0)} y2={y(0)} className="stroke-border" strokeWidth={1} />
      {items.map((item, i) => {
        const cx = PAD.left + slot * i + slot / 2;
        const top = item.value === null ? y(0) : y(item.value);
        return (
          <g key={`${item.label}-${i}`} className={color}>
            <rect x={cx - barW / 2} y={top} width={barW} height={y(0) - top} fill="currentColor" rx={1}>
              <title>{`${item.label}: ${item.value ?? "—"}`}</title>
            </rect>
            <text x={cx} y={top - 3} textAnchor="middle" className="fill-foreground text-[9px]">{item.value ?? ""}</text>
            <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[9px]">{item.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** SGPA, CGPA and backlog progression of one student, published results only. */
export function ProgressionCharts({ points, maxGradePoint }: { points: ProgressionPoint[]; maxGradePoint: number }) {
  const labels = points.map((p) => `S${p.semester}`);
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">SGPA and CGPA by semester</h3>
        <LineChart
          title="SGPA and CGPA trend"
          labels={labels}
          max={maxGradePoint}
          series={[
            { label: "SGPA", color: "text-informational", values: points.map((p) => p.sgpa) },
            { label: "CGPA", color: "text-success", values: points.map((p) => p.cgpa) },
          ]}
        />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-semibold">Active backlogs by semester</h3>
        <BarChart title="Backlog progression" items={points.map((p, i) => ({ label: labels[i], value: p.activeBacklogs }))} max={Math.max(1, ...points.map((p) => p.activeBacklogs))} color="text-warning" />
      </div>
    </div>
  );
}
