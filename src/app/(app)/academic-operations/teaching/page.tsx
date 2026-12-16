import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Meter, Section, StatGrid, percent } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getFilterOptions, getTeachingDashboard, type TeachingDashboardRow } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Syllabus progress · Lecture Planning · Student 360" };

const PACE = { AHEAD: "success", ON_TRACK: "success", BEHIND: "warning", UNKNOWN: "neutral" } as const;
const PACE_LABEL = { AHEAD: "Ahead", ON_TRACK: "On track", BEHIND: "Behind", UNKNOWN: "No dated lectures" } as const;

function paceText(row: TeachingDashboardRow) {
  const { gap, expectedPercent } = row.pace;
  if (gap === null) return "Syllabus pace is unknown until the planned lectures are scheduled";
  const points = Math.abs(gap);
  return `${points} percentage point${points === 1 ? "" : "s"} ${gap < 0 ? "behind" : gap > 0 ? "ahead of" : "on"} the plan (expected ${percent(expectedPercent)})`;
}

function Detail({ row }: { row: TeachingDashboardRow }) {
  const live = row.topics.filter((t) => !t.archived);
  return (
    <div className="grid gap-4 border-t bg-muted/20 p-4 lg:grid-cols-3">
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-muted-foreground">Module-wise progress</h3>
        {row.modules.map((m) => (
          <div key={m.title ?? "none"} className="space-y-1">
            <div className="flex justify-between gap-2 text-sm"><span className="truncate">{m.title ?? "Topics without a module"}{m.complete && <span className="text-success"> · complete</span>}</span><span className="tabular-nums text-muted-foreground">{m.completed}/{m.total} subtopics</span></div>
            <Meter total={m.total} segments={[{ value: m.completed, className: "bg-success" }]} label={`${m.title ?? "No module"}: ${m.completed} of ${m.total} subtopics`} />
          </div>
        ))}
        <h3 className="pt-2 text-xs font-semibold uppercase text-muted-foreground">Theory and practical</h3>
        {(["THEORY", "PRACTICAL"] as const).map((t) => (
          <p key={t} className="flex justify-between text-sm"><span>{t === "THEORY" ? "Theory" : "Practical"}</span><span className="tabular-nums text-muted-foreground">{row.types[t].completed}/{row.types[t].total} · {percent(row.types[t].percent)}</span></p>
        ))}
      </div>
      <div className="space-y-1 lg:col-span-1">
        <h3 className="text-xs font-semibold uppercase text-muted-foreground">Topic-wise progress</h3>
        <ul className="max-h-72 space-y-1 overflow-auto text-sm">
          {live.map((t) => (
            <li key={t.topicId} className="flex items-center justify-between gap-2">
              <span className="truncate" title={t.name}>{t.name}</span>
              <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-muted-foreground">
                {t.complete && <StatusBadge status="success">Complete</StatusBadge>}
                {t.completed}/{t.total}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase text-muted-foreground">Faculty teaching activity</h3>
        {row.facultyActivity.length === 0 ? <p className="text-sm text-muted-foreground">No subtopics recorded yet.</p> : (
          <ul className="space-y-1 text-sm">
            {row.facultyActivity.map((f) => <li key={f.facultyId} className="flex justify-between gap-2"><span className="truncate">{f.facultyName}</span><span className="tabular-nums text-muted-foreground">{f.subtopics} {f.subtopics === 1 ? "subtopic" : "subtopics"}{f.lastDate ? ` · ${f.lastDate}` : ""}</span></li>)}
          </ul>
        )}
        {row.atRisk.length > 0 && (
          <div className="space-y-1 pt-2">
            <h3 className="text-xs font-semibold uppercase text-muted-foreground">At risk</h3>
            <ul className="list-disc space-y-0.5 pl-4 text-sm">{row.atRisk.map((r) => <li key={r}>{r}</li>)}</ul>
          </div>
        )}
      </div>
    </div>
  );
}

export default async function TeachingProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const [dash, options] = await Promise.all([getTeachingDashboard(actor, filter), getFilterOptions(actor)]);
  const filterKeys = caps.staff ? (["academicYear", "dept", "program", "section", "semester", "subject", "faculty"] as const) : (["subject"] as const);
  const rows = dash.rows;
  const sum = (pick: (r: TeachingDashboardRow) => number) => rows.reduce((a, r) => a + pick(r), 0);

  return (
    <>
      <PageHeader
        title="Syllabus progress"
        description="Syllabus coverage (completed subtopics), schedule completion (held lectures) and syllabus pace (subtopic coverage against the plan) per section. Subtopics count in any teaching order."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Syllabus progress" }]}
      />
      <OpsFilters options={options} keys={[...filterKeys]} />
      {rows.length === 0 ? (
        <EmptyState icon={ListChecks} title="No teaching plans to report on" description={dash.unstructuredPlans ? `${dash.unstructuredPlans} section plan(s) in scope use a flat session list and have no syllabus structure.` : "Syllabus progress appears once a section plan is created from a published teaching plan."} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Syllabus coverage", value: percent(dash.summary.coveragePercent), hint: `${dash.summary.completed} of ${dash.summary.subtopics} subtopics` },
              { label: "Total subtopics", value: String(dash.summary.subtopics), hint: `${sum((r) => r.counts.modules)} modules · ${sum((r) => r.counts.topics)} topics` },
              { label: "Completed / pending subtopics", value: `${dash.summary.completed} / ${dash.summary.subtopics - dash.summary.completed}`, hint: `${sum((r) => r.completedTopics)} topics · ${sum((r) => r.completedModules)} modules complete` },
              { label: "Out of order / different lecture", value: `${sum((r) => r.outOfOrder)} / ${sum((r) => r.differentLecture)}`, hint: "Subtopics taught early, or in a lecture other than the planned one" },
              { label: "Scheduled lectures", value: String(sum((r) => r.schedule.scheduled)), hint: `${sum((r) => r.schedule.completed)} completed` },
              { label: "Not conducted / cancelled", value: `${sum((r) => r.schedule.notConducted)} / ${sum((r) => r.schedule.cancelled)}` },
              { label: "At risk", value: String(dash.summary.atRisk), hint: "Sections behind plan" },
            ]}
          />
          <Section title={`Sections (${rows.length})`}>
            <div className="divide-y">
              {rows.map((r) => (
                <details key={r.planId} className="group">
                  <summary className="grid cursor-pointer list-none gap-3 px-4 py-3 hover:bg-muted/40 md:grid-cols-[minmax(12rem,1.2fr)_1fr_1fr_1fr] md:items-center">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium"><span className="font-mono text-xs">{r.subjectCode}</span> {r.subjectName}</p>
                      <p className="truncate text-xs text-muted-foreground">Section {r.sectionName} · Semester {r.semester} · {r.facultyName}</p>
                      {(r.outOfOrder > 0 || r.differentLecture > 0) && <p className="text-xs text-muted-foreground">{r.outOfOrder} subtopic(s) taught out of planned order · {r.differentLecture} in a different lecture</p>}
                    </div>
                    <div className="space-y-1"><p className="text-xs text-muted-foreground">Syllabus coverage · {r.coverage.completed}/{r.coverage.total} subtopics{r.coverage.usesPartial ? " (partial sessions weighted)" : ""}</p><Meter total={100} segments={[{ value: r.coverage.percent ?? 0, className: "bg-success" }]} label={`Coverage ${percent(r.coverage.percent)}`} /><p className="text-sm font-semibold tabular-nums">{percent(r.coverage.percent)}</p></div>
                    <div className="space-y-1"><p className="text-xs text-muted-foreground">Schedule completion · {r.schedule.completed}/{r.schedule.scheduled} lectures</p><Meter total={100} segments={[{ value: r.schedule.percent ?? 0, className: "bg-informational" }]} label={`Schedule completion ${percent(r.schedule.percent)}`} /><p className="text-sm font-semibold tabular-nums">{percent(r.schedule.percent)}</p></div>
                    <div className="space-y-1"><p className="text-xs text-muted-foreground" title="Syllabus pace: subtopic coverage against the coverage planned by today">Syllabus pace</p><StatusBadge status={PACE[r.pace.status]}>{PACE_LABEL[r.pace.status]}</StatusBadge><p className="text-xs text-muted-foreground">{paceText(r)}</p></div>
                  </summary>
                  <Detail row={r} />
                </details>
              ))}
            </div>
          </Section>
          {dash.unstructuredPlans > 0 && <p className="text-xs text-muted-foreground">{dash.unstructuredPlans} section plan(s) in scope follow a flat session list and are not included; see Progress.</p>}
        </>
      )}
    </>
  );
}
