import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AlertConfigForm } from "@/components/academic-operations/alert-config-form";
import { HelpLabel, SCHEDULE_PACE_HELP, SYLLABUS_PACE_HELP } from "@/components/academic-operations/help-label";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Section, StatGrid, TimetableStateBadge, percent } from "@/components/academic-operations/ops-ui";
import { HealthSplit } from "@/components/academic-operations/progress-charts";
import { ChangesTable } from "@/components/academic-operations/progress-tables";
import { AttentionPanel, ExtraClassSection } from "@/components/academic-operations/report-sections";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { getAlertConfig, getExtraClassReport, getFilterOptions, getOverview, getTeachingDashboard, listHistory, pageSchema } from "@/modules/academic-operations";
import { getCaps } from "./caps";
import { resolveReportFilter } from "./period";

export const metadata: Metadata = { title: "Overview · Lecture Planning · Student 360" };

const READY_ROWS = 12;

export default async function AcademicOperationsOverview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  // Students and faculty who only see their own classes work from the Timetable.
  if (!caps.staff || caps.facultyOnly) redirect("/academic-operations/timetable");

  const raw = await searchParams;
  const options = await getFilterOptions(actor);
  const { filter, defaults } = resolveReportFilter(raw, options);
  const { page: extraPage } = pageSchema.parse({ page: raw.xpage });
  const [overview, syllabus, extra, recent, config] = await Promise.all([
    getOverview(actor, filter),
    getTeachingDashboard(actor, filter),
    getExtraClassReport(actor, filter, { page: extraPage }),
    listHistory(actor, {}, 6),
    caps.manage ? getAlertConfig(actor) : null,
  ]);
  const { totals, timetable } = overview;
  const pace = { behind: syllabus.rows.filter((r) => r.pace.status === "BEHIND").length, onTrack: syllabus.rows.filter((r) => r.pace.status === "ON_TRACK" || r.pace.status === "AHEAD").length, unknown: syllabus.rows.filter((r) => r.pace.status === "UNKNOWN").length };
  const progressQuery = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v && k !== "xpage" ? [[k, v]] : []))).toString();
  const progressHref = `/academic-operations/progress${progressQuery ? `?${progressQuery}` : ""}`;
  const attentionSections = new Set(overview.attention.map((a) => a.sectionId)).size;
  const notReady = overview.sections.filter((s) => s.timetable !== "COMPLETE");

  return (
    <>
      <PageHeader
        title="Lecture Planning"
        description="The semester at a glance: are the timetables complete, how many lectures are done, who is behind, and what needs attention."
        breadcrumbs={[{ label: "Lecture Planning" }]}
        actions={<HelpHint to="aoOverview" />}
      />
      <OpsFilters options={options} keys={["academicYear", "semester", "dept", "program", "section", "subject", "faculty"]} defaults={defaults} />
      {totals.plans === 0 && overview.sections.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No lecture plans yet"
          description="Create a lecture plan for a subject and section, then generate the timetable from the semester calendar."
          action={caps.manage ? <Link href="/academic-operations/plans" className="text-sm font-medium text-informational hover:underline">Go to lecture plans</Link> : undefined}
        />
      ) : (
        <>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold">Required classes</h2>
            <StatGrid
              stats={[
                { label: "Required", value: totals.required.toLocaleString(), hint: `${totals.plans} lecture plan(s)` },
                { label: "Scheduled", value: totals.scheduled.toLocaleString(), hint: "Required with a live slot" },
                { label: "Completed", value: totals.completed.toLocaleString(), hint: "Required, conducted" },
                { label: "Pending", value: totals.pending.toLocaleString(), hint: "Required minus completed" },
                { label: "Unscheduled", value: totals.unscheduled.toLocaleString(), hint: "Required, no live slot" },
              ]}
            />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold">Extra classes</h2>
              <StatGrid stats={[{ label: "Extra scheduled", value: totals.extraScheduled.toLocaleString(), hint: "Not part of the requirement" }, { label: "Extra completed", value: totals.extraCompleted.toLocaleString(), hint: "Never reduces pending" }]} />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-sm font-semibold">Academic progress</h2>
              <StatGrid
                stats={[
                  { label: "Schedule pace", value: `${totals.onTrack} / ${totals.attention} / ${totals.critical}`, hint: "Subjects on track / attention / critical", help: SCHEDULE_PACE_HELP },
                  { label: "Syllabus pace", value: syllabus.rows.length ? `${pace.onTrack} / ${pace.behind}` : "—", hint: syllabus.rows.length ? `Subjects on track / behind · coverage ${percent(syllabus.summary.coveragePercent)}` : "No structured teaching plans", help: SYLLABUS_PACE_HELP },
                  { label: "Sections needing attention", value: String(attentionSections), hint: `${overview.attention.length} finding(s)` },
                ]}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold">Timetable health</h2>
            <StatGrid
              stats={[
                { label: "Complete timetables", value: `${timetable.complete} of ${timetable.sections}`, hint: "Sections with every required lecture scheduled" },
                { label: "Incomplete timetables", value: String(timetable.incomplete), hint: "Unscheduled required lectures" },
                { label: "Insufficient capacity", value: String(timetable.insufficientCapacity), hint: "Lectures may not fit the free slots" },
                { label: "Upcoming classes", value: totals.upcomingClasses.toLocaleString(), hint: "Scheduled from today, required and extra" },
                { label: "Cancelled classes", value: totals.cancelledClasses.toLocaleString(), hint: "Required and extra" },
                { label: "Not conducted", value: totals.notConductedClasses.toLocaleString(), hint: `${totals.overdueUnmarked} past class(es) still unmarked` },
              ]}
            />
          </div>

          <Section title={`Needs attention (${overview.attention.length})`} actions={<Link href={progressHref} className="text-xs text-informational hover:underline">Open Progress</Link>}>
            <AttentionPanel items={overview.attention} progressHref={progressHref} />
          </Section>

          <div className="grid gap-4 lg:grid-cols-3">
            <Section title={`Are all sections ready? (${timetable.sections - notReady.length} of ${timetable.sections})`} className="lg:col-span-2">
              {notReady.length === 0 ? (
                <p className="px-4 py-6 text-center text-sm text-muted-foreground">Every section has a complete timetable.</p>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader><TableRow><TableHead>Section</TableHead><TableHead>Timetable</TableHead><TableHead className="text-right">Unscheduled</TableHead><TableHead className="text-right">May not fit</TableHead></TableRow></TableHeader>
                    <TableBody>
                      {notReady.slice(0, READY_ROWS).map((s) => (
                        <TableRow key={`${s.sectionId}|${s.academicYear}|${s.semester}`}>
                          <TableCell><Link href={`${progressHref}${progressHref.includes("?") ? "&" : "?"}section=${s.sectionId}`} className="hover:underline">Section {s.sectionName} · {s.programLabel}</Link></TableCell>
                          <TableCell><TimetableStateBadge state={s.timetable} /></TableCell>
                          <TableCell className="text-right tabular-nums">{s.progress.total.unscheduled}</TableCell>
                          <TableCell className="text-right tabular-nums">{s.capacityShortfall}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                  {notReady.length > READY_ROWS && <p className="border-t px-4 py-2 text-xs text-muted-foreground">and {notReady.length - READY_ROWS} more sections in Progress.</p>}
                </div>
              )}
            </Section>
            <Section title="Schedule pace by subject"><HealthSplit totals={totals} /></Section>
          </div>
          {overview.attendanceTruncated && <p className="text-xs text-muted-foreground">The attendance report was too large to read in full, so attendance risk may be incomplete. Narrow the selection by department, program or section.</p>}

          <ExtraClassSection report={extra} pathname="/academic-operations" params={raw} />

          <Section title="Recent changes" actions={<Link href="/academic-operations/changes" className="text-xs text-informational hover:underline">Full history</Link>}>
            {recent.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No schedule changes recorded yet.</p> : <div className="overflow-x-auto"><ChangesTable changes={recent} /></div>}
          </Section>

          {config && (
            <details className="rounded-lg border bg-card">
              <summary className="cursor-pointer px-4 py-2 text-sm font-semibold">
                <HelpLabel label="Health thresholds (Schedule pace)" help={SCHEDULE_PACE_HELP} />
              </summary>
              <div className="border-t"><AlertConfigForm departments={options.departments} initial={config} canEdit /></div>
            </details>
          )}
        </>
      )}
      <HelpReferences actor={actor} to={["aoOverview", "aoPaceStatus", "aoThresholds", "aoPlans", "aoCalendar", "aoTimetable", "aoChanges"]} />
    </>
  );
}
