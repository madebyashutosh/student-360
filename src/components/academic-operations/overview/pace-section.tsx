import { AlertTriangle, CheckCircle2, CircleHelp, OctagonAlert, TrendingDown } from "lucide-react";
import type { ComponentType } from "react";
import { HelpLabel, SCHEDULE_PACE_HELP, SYLLABUS_PACE_HELP } from "@/components/academic-operations/help-label";
import { percent } from "@/components/academic-operations/ops-ui";
import type { OverviewData } from "@/modules/academic-operations/shared";
import { PANEL } from "./motion";

interface Part {
  label: string;
  value: number;
  bar: string;
  text: string;
  icon: ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  meaning: string;
}

function PaceBar({ title, help, parts, empty, footer }: { title: string; help: string; parts: Part[]; empty: string; footer?: string }) {
  const sum = parts.reduce((n, p) => n + p.value, 0);
  const label = `${title}: ${parts.map((p) => `${p.label} ${p.value}`).join(", ")}`;
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-medium"><HelpLabel label={title} help={help} /></h3>
      {sum === 0 ? (
        <p className="text-sm text-muted-foreground">{empty}</p>
      ) : (
        <div className="flex h-3 gap-px overflow-hidden rounded-md bg-muted" role="img" aria-label={label}>
          {parts.map((p, i) => (
            <div key={p.label} title={`${p.label}: ${p.value}. ${p.meaning}`} className={`ops-grow ${p.bar}`} style={{ width: `${(p.value / sum) * 100}%`, "--ops-delay": `${i * 90}ms` } as React.CSSProperties} />
          ))}
        </div>
      )}
      <ul className="grid gap-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center justify-between gap-2" title={p.meaning}>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <p.icon className={`size-3.5 shrink-0 ${p.text}`} aria-hidden />
              <span className="truncate">{p.label}</span>
            </span>
            <span className="font-semibold tabular-nums">{p.value}</span>
          </li>
        ))}
      </ul>
      {footer && <p className="text-xs text-muted-foreground">{footer}</p>}
    </div>
  );
}

export interface SyllabusPace {
  total: number;
  onTrack: number;
  behind: number;
  unknown: number;
  coveragePercent: number | null;
}

/** Schedule pace (lectures) and syllabus pace (subtopics) side by side. They are separate measures and are never merged. */
export function PaceSection({ totals, syllabus }: { totals: OverviewData["totals"]; syllabus: SyllabusPace }) {
  return (
    <section aria-labelledby="ops-pace" className={`${PANEL} p-4`}>
      <h2 id="ops-pace" className="mb-3 text-sm font-semibold">Academic progress by subject</h2>
      <div className="grid gap-6 md:grid-cols-2 md:divide-x md:[&>*:first-child]:pr-6 md:[&>*:nth-child(2)]:pl-6">
        <PaceBar
          title="Schedule pace"
          help={SCHEDULE_PACE_HELP}
          empty="No subjects with a lecture plan."
          parts={[
            { label: "On track", value: totals.onTrack, bar: "bg-chart-active", text: "text-chart-active", icon: CheckCircle2, meaning: "Completed lectures are keeping up with the schedule." },
            { label: "Attention required", value: totals.attention, bar: "bg-chart-pending", text: "text-chart-pending", icon: AlertTriangle, meaning: "Behind the schedule by more than the attention threshold." },
            { label: "Critical", value: totals.critical, bar: "bg-chart-suspended", text: "text-chart-suspended", icon: OctagonAlert, meaning: "Behind the schedule by more than the critical threshold." },
          ]}
        />
        <PaceBar
          title="Syllabus pace"
          help={SYLLABUS_PACE_HELP}
          empty="No structured teaching plans in this selection."
          footer={syllabus.total ? `Syllabus coverage ${percent(syllabus.coveragePercent)} across ${syllabus.total} subject(s)` : undefined}
          parts={[
            { label: "On track or ahead", value: syllabus.onTrack, bar: "bg-chart-active", text: "text-chart-active", icon: CheckCircle2, meaning: "Subtopics covered are at or beyond the plan for today." },
            { label: "Behind", value: syllabus.behind, bar: "bg-chart-suspended", text: "text-chart-suspended", icon: TrendingDown, meaning: "Fewer subtopics covered than planned by today." },
            { label: "Not measured", value: syllabus.unknown, bar: "bg-chart-inactive", text: "text-muted-foreground", icon: CircleHelp, meaning: "No dated subtopic plan to compare against." },
          ]}
        />
      </div>
    </section>
  );
}
