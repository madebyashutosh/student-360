import Link from "next/link";
import { HealthBadge } from "@/components/academic-operations/ops-ui";
import type { HealthStatus } from "@/modules/academic-operations/calc";
import type { OverviewData } from "@/modules/academic-operations/shared";
import { PANEL } from "./motion";

interface Row {
  key: string;
  label: string;
  sub: string;
  required: number;
  completed: number;
  href?: string;
  health?: HealthStatus;
}

const BAR: Record<HealthStatus, string> = { ON_TRACK: "bg-chart-active", ATTENTION: "bg-chart-pending", CRITICAL: "bg-chart-suspended", NOT_SCHEDULED: "bg-chart-inactive", NOT_PLANNED: "bg-chart-inactive" };

/**
 * Completion by department when the selection spans several, otherwise by section. Sums are of the backend's own counts;
 * a section's bar colour is its backend schedule-pace status. Departments have no status of their own, so they use one neutral colour.
 */
export function ComparisonSection({ sections, departments, progressHref }: { sections: OverviewData["sections"]; departments: { id: string; name: string }[]; progressHref: string }) {
  const byDepartment = new Set(sections.map((s) => s.departmentId)).size > 1;
  const names = new Map(departments.map((d) => [d.id, d.name]));
  const rows: Row[] = [];
  if (byDepartment) {
    const groups = new Map<string, Row>();
    const counts = new Map<string, number>();
    for (const s of sections) {
      const row = groups.get(s.departmentId) ?? { key: s.departmentId, label: names.get(s.departmentId) ?? "Department", sub: "", required: 0, completed: 0 };
      row.required += s.progress.total.required;
      row.completed += s.progress.total.completed;
      counts.set(s.departmentId, (counts.get(s.departmentId) ?? 0) + 1);
      row.sub = `${counts.get(s.departmentId)} section(s)`;
      groups.set(s.departmentId, row);
    }
    rows.push(...groups.values());
  } else {
    const sep = progressHref.includes("?") ? "&" : "?";
    for (const s of sections) rows.push({ key: `${s.sectionId}|${s.academicYear}|${s.semester}`, label: `Section ${s.sectionName}`, sub: `${s.programLabel} · Sem ${s.semester}`, required: s.progress.total.required, completed: s.progress.total.completed, href: `${progressHref}${sep}section=${s.sectionId}`, health: s.health.status });
  }
  const measured = rows.filter((r) => r.required > 0).sort((a, b) => a.completed / a.required - b.completed / b.required || a.label.localeCompare(b.label));
  const unmeasured = rows.length - measured.length;

  return (
    <section aria-labelledby="ops-compare" className={PANEL}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2">
        <h2 id="ops-compare" className="text-sm font-semibold">{byDepartment ? "Completion by department" : "Completion by section"}</h2>
        <p className="text-xs text-muted-foreground">Lowest completion first · % of each row&apos;s own required lectures</p>
      </div>
      {measured.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">No required lectures to compare in this selection.</p>
      ) : (
        <ul className="max-h-96 divide-y overflow-y-auto" aria-label={byDepartment ? "Departments by lecture completion" : "Sections by lecture completion"}>
          {measured.map((r, i) => {
            const pct = Math.round((r.completed / r.required) * 100);
            const label = r.href ? <Link href={r.href} className="truncate font-medium hover:underline">{r.label}</Link> : <span className="truncate font-medium">{r.label}</span>;
            return (
              <li key={r.key} className="grid gap-1.5 px-4 py-2.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <div className="flex min-w-0 items-baseline gap-2">{label}<span className="truncate text-xs text-muted-foreground">{r.sub}</span></div>
                  <div className="flex shrink-0 items-center gap-2">
                    {r.health && <span className="hidden sm:inline"><HealthBadge status={r.health} /></span>}
                    <span className="w-24 text-right text-xs tabular-nums text-muted-foreground">{r.completed.toLocaleString()} / {r.required.toLocaleString()}</span>
                    <span className="w-10 text-right font-semibold tabular-nums">{pct}%</span>
                  </div>
                </div>
                <div className="h-2 overflow-hidden rounded-md bg-muted" role="img" aria-label={`${r.label}: ${r.completed} of ${r.required} required lectures completed, ${pct}%`}>
                  <div className={`ops-grow h-full ${r.health ? BAR[r.health] : "bg-chart-3"}`} style={{ width: `${pct}%`, "--ops-delay": `${Math.min(i, 8) * 40}ms` } as React.CSSProperties} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {unmeasured > 0 && <p className="border-t px-4 py-2 text-xs text-muted-foreground">{unmeasured} {byDepartment ? "department(s)" : "section(s)"} with no required lectures are not shown.</p>}
    </section>
  );
}
