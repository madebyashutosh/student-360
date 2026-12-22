import { cn } from "@/lib/utils";

const W = 420;
const H = 170;
const PAD = { top: 12, right: 12, bottom: 24, left: 34 };

/** Line chart over time with an optional threshold rule. Semantic colours only; gaps stay gaps. */
export function TrendChart({
  points,
  unit,
  threshold,
  title,
  className,
}: {
  points: { label: string; value: number | null }[];
  unit: "%" | "count";
  threshold?: number;
  title: string;
  className?: string;
}) {
  const values = points.flatMap((p) => (p.value === null ? [] : [p.value]));
  const top = unit === "%" ? 100 : Math.max(1, ...values, threshold ?? 0);
  const bottom = unit === "%" ? Math.max(0, Math.floor((Math.min(...values, threshold ?? 100) - 10) / 10) * 10) : 0;
  const x = (i: number) => (points.length === 1 ? W / 2 : PAD.left + (i * (W - PAD.left - PAD.right)) / (points.length - 1));
  const y = (v: number) => PAD.top + (1 - (v - bottom) / (top - bottom || 1)) * (H - PAD.top - PAD.bottom);
  const ticks = [bottom, (bottom + top) / 2, top].map((t) => Math.round(t));
  const fmt = (v: number) => (unit === "%" ? `${v.toFixed(1)}%` : String(v));
  const step = Math.max(1, Math.ceil(points.length / 6));
  const segments: { x: number; y: number; v: number; label: string }[][] = [[]];
  points.forEach((p, i) => {
    if (p.value === null) segments.push([]);
    else segments[segments.length - 1]!.push({ x: x(i), y: y(p.value), v: p.value, label: p.label });
  });
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={title} className={cn("w-full", className)}>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} className="stroke-border" strokeWidth={1} />
          <text x={PAD.left - 6} y={y(t) + 3} textAnchor="end" className="fill-muted-foreground text-[10px]">
            {t}
            {unit === "%" ? "%" : ""}
          </text>
        </g>
      ))}
      {threshold !== undefined && (
        <g>
          <line x1={PAD.left} x2={W - PAD.right} y1={y(threshold)} y2={y(threshold)} className="stroke-warning/60" strokeWidth={1} strokeDasharray="4 3" />
          <text x={W - PAD.right} y={y(threshold) - 3} textAnchor="end" className="fill-muted-foreground text-[10px]">
            Threshold {threshold}
            {unit === "%" ? "%" : ""}
          </text>
        </g>
      )}
      {points.map((p, i) =>
        i % step === 0 ? (
          <text key={`${p.label}-${i}`} x={x(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
            {p.label}
          </text>
        ) : null,
      )}
      {segments.map((seg, i) => (
        <g key={i} className="text-informational/70">
          {seg.length > 1 && <polyline points={seg.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinejoin="round" />}
          {seg.map((p) => (
            <circle key={p.x} cx={p.x} cy={p.y} r={2.5} fill="currentColor">
              <title>{`${p.label}: ${fmt(p.v)}`}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  );
}
