import { Ban, CalendarClock, CalendarX2, CircleCheck, CircleDashed, Gauge } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import type { OverviewData } from "@/modules/academic-operations/shared";
import { CountUp } from "./count-up";
import { PANEL } from "./motion";

type Icon = ComponentType<{ className?: string; "aria-hidden"?: boolean }>;

function Tile({ icon: Icon, tone, label, value, hint }: { icon: Icon; tone: string; label: string; value: number; hint: ReactNode }) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-md border bg-background/40 p-2.5 transition-colors hover:border-foreground/20">
      <Icon className={`mt-0.5 size-4 shrink-0 ${tone}`} aria-hidden />
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="text-lg font-semibold leading-tight tabular-nums"><CountUp value={value} /></p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    </div>
  );
}

/** Section readiness as one bar, plus the class-status counts behind it. */
export function TimetableHealth({ timetable, totals }: { timetable: OverviewData["timetable"]; totals: OverviewData["totals"] }) {
  const parts = [
    { label: "Complete", value: timetable.complete, bar: "bg-chart-active" },
    { label: "Incomplete", value: timetable.incomplete, bar: "bg-chart-pending" },
    { label: "Insufficient capacity", value: timetable.insufficientCapacity, bar: "bg-chart-suspended" },
    { label: "No lecture plan", value: timetable.noPlan, bar: "bg-chart-inactive" },
  ];
  const label = `Timetable state of ${timetable.sections} section(s): ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`;
  return (
    <section aria-labelledby="ops-timetable" className={`${PANEL} p-4`}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="ops-timetable" className="text-sm font-semibold">Timetable health</h2>
        <p className="text-xs text-muted-foreground">{timetable.complete} of {timetable.sections} section timetables complete</p>
      </div>
      <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={label}>
        {parts.map((p, i) => (
          <div key={p.label} title={`${p.label}: ${p.value}`} className={`ops-grow ${p.bar}`} style={{ width: `${timetable.sections ? (p.value / timetable.sections) * 100 : 0}%`, "--ops-delay": `${i * 90}ms` } as React.CSSProperties} />
        ))}
      </div>
      <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        {parts.map((p) => (
          <li key={p.label} className="inline-flex items-center gap-1.5">
            <span className={`size-2.5 rounded-sm ${p.bar}`} aria-hidden />
            {p.label} <span className="font-medium tabular-nums text-foreground">{p.value}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        <Tile icon={CircleCheck} tone="text-chart-active" label="Complete timetables" value={timetable.complete} hint={`of ${timetable.sections} · every required lecture scheduled`} />
        <Tile icon={CircleDashed} tone="text-chart-pending" label="Incomplete timetables" value={timetable.incomplete} hint="Unscheduled required lectures" />
        <Tile icon={Gauge} tone="text-chart-suspended" label="Insufficient capacity" value={timetable.insufficientCapacity} hint="Lectures may not fit the free slots" />
        <Tile icon={CalendarClock} tone="text-chart-3" label="Upcoming classes" value={totals.upcomingClasses} hint="Scheduled from today, required and extra" />
        <Tile icon={CalendarX2} tone="text-chart-suspended" label="Cancelled classes" value={totals.cancelledClasses} hint="Required and extra" />
        <Tile icon={Ban} tone="text-chart-pending" label="Not conducted" value={totals.notConductedClasses} hint={`${totals.overdueUnmarked} past class(es) still unmarked`} />
      </div>
    </section>
  );
}

