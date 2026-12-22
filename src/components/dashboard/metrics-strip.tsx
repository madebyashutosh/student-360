import Link from "next/link";
import { Sparkline } from "@/components/dashboard/sparkline";
import { TONE_DOT } from "@/components/dashboard/tone";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type { Metric } from "@/modules/dashboard/shared";

/** One bordered strip of divided figures, each linking to the screen behind it. */
export function MetricsStrip({ metrics }: { metrics: Metric[] }) {
  if (!metrics.length) return null;
  return (
    <Card className="overflow-hidden">
      <dl
        className={cn(
          "grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-y-0 lg:divide-x",
          metrics.length >= 5 ? "lg:grid-cols-5" : metrics.length === 4 ? "lg:grid-cols-4" : metrics.length === 3 ? "lg:grid-cols-3" : "lg:grid-cols-2",
        )}
      >
        {metrics.map((m) => (
          <Link
            key={m.key}
            href={m.href}
            className="group flex items-start justify-between gap-3 px-4 py-3 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:border-b lg:border-b-0"
          >
            <div className="min-w-0 space-y-0.5">
              <dt className="flex items-center gap-1.5 truncate text-xs font-medium text-muted-foreground">
                {m.tone && m.tone !== "neutral" && <span className={cn("size-1.5 shrink-0 rounded-sm", TONE_DOT[m.tone])} aria-hidden />}
                <span className="truncate">{m.label}</span>
              </dt>
              <dd className="text-2xl font-semibold tabular-nums">{m.value}</dd>
              {m.context && <p className="line-clamp-2 text-xs text-muted-foreground">{m.context}</p>}
            </div>
            {m.spark && <Sparkline values={m.spark} className="mt-1 h-6 w-[72px] shrink-0 text-informational/60" />}
          </Link>
        ))}
      </dl>
    </Card>
  );
}
