import type { Metadata } from "next";
import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AlertConfigForm } from "@/components/academic-operations/alert-config-form";
import { HelpLabel, SCHEDULE_PACE_HELP } from "@/components/academic-operations/help-label";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Section, TimetableStateBadge } from "@/components/academic-operations/ops-ui";
import { ActivityTrend } from "@/components/academic-operations/overview/activity-trend";
import { ComparisonSection } from "@/components/academic-operations/overview/comparison";
import { CompletionOverview } from "@/components/academic-operations/overview/completion-overview";
import { DashboardSkeleton } from "@/components/academic-operations/overview/dashboard-skeleton";
import { IssueCentre } from "@/components/academic-operations/overview/issue-centre";
import { Rise } from "@/components/academic-operations/overview/motion";
import { PaceSection } from "@/components/academic-operations/overview/pace-section";
import { TimetableHealth } from "@/components/academic-operations/overview/timetable-health";
import { ChangesTable } from "@/components/academic-operations/progress-tables";
import { ExtraClassSection } from "@/components/academic-operations/report-sections";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { getAlertConfig, getExtraClassReport, getFilterOptions, getOverview, getTeachingDashboard, listHistory, pageSchema, type FilterOptions, type FilterValues } from "@/modules/academic-operations";
import type { Actor } from "@/lib/permissions/types";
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
  // A new filter selection remounts the boundary, so the previous charts give way to a skeleton instead of lingering.
  const selection = JSON.stringify(Object.entries(raw).sort());

  return (
    <>
      <PageHeader
        title="Lecture Planning"
        description="The semester at a glance: are the timetables complete, how many lectures are done, who is behind, and what needs attention."
        breadcrumbs={[{ label: "Lecture Planning" }]}
        actions={<HelpHint to="aoOverview" />}
      />
      <OpsFilters options={options} keys={["academicYear", "semester", "dept", "program", "section", "subject", "faculty"]} defaults={defaults} />
      <Suspense key={selection} fallback={<DashboardSkeleton />}>
        <Dashboard actor={actor} caps={caps} raw={raw} filter={filter} options={options} />
      </Suspense>
      <HelpReferences actor={actor} to={["aoOverview", "aoPaceStatus", "aoThresholds", "aoPlans", "aoCalendar", "aoTimetable", "aoChanges"]} />
    </>
  );
}

async function Dashboard({ actor, caps, raw, filter, options }: { actor: Actor; caps: Awaited<ReturnType<typeof getCaps>>; raw: Record<string, string | undefined>; filter: FilterValues; options: FilterOptions }) {
  const { page: extraPage } = pageSchema.parse({ page: raw.xpage });
  const [overview, syllabus, extra, recent, config] = await Promise.all([
    getOverview(actor, filter),
    getTeachingDashboard(actor, filter),
    getExtraClassReport(actor, filter, { page: extraPage }),
    listHistory(actor, {}, 6),
    caps.manage ? getAlertConfig(actor) : null,
  ]);
  const { totals, timetable } = overview;
  const syllabusPace = {
    total: syllabus.rows.length,
    behind: syllabus.rows.filter((r) => r.pace.status === "BEHIND").length,
    onTrack: syllabus.rows.filter((r) => r.pace.status === "ON_TRACK" || r.pace.status === "AHEAD").length,
    unknown: syllabus.rows.filter((r) => r.pace.status === "UNKNOWN").length,
    coveragePercent: syllabus.summary.coveragePercent,
  };
  const progressQuery = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v && k !== "xpage" ? [[k, v]] : []))).toString();
  const progressHref = `/academic-operations/progress${progressQuery ? `?${progressQuery}` : ""}`;
  const attentionSections = new Set(overview.attention.map((a) => a.sectionId)).size;
  const notReady = overview.sections.filter((s) => s.timetable !== "COMPLETE");
  const today = new Date().toISOString().slice(0, 10);

  if (totals.plans === 0 && overview.sections.length === 0) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="No lecture plans yet"
        description="Create a lecture plan for a subject and section, then generate the timetable from the semester calendar."
        action={caps.manage ? <Link href="/academic-operations/plans" className="text-sm font-medium text-informational hover:underline">Go to lecture plans</Link> : undefined}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Rise index={0}><CompletionOverview totals={totals} /></Rise>

      <Rise index={1}>
        <Section title={`Needs attention (${overview.attention.length} finding(s) in ${attentionSections} section(s))`} actions={<Link href={progressHref} className="text-xs text-informational hover:underline">Open Progress</Link>}>
          <IssueCentre items={overview.attention} base={{ academicYear: filter.academicYear, semester: filter.semester ? String(filter.semester) : undefined }} />
        </Section>
      </Rise>

      <div className="grid gap-4 xl:grid-cols-2">
        <Rise index={2} fill><PaceSection totals={totals} syllabus={syllabusPace} /></Rise>
        <Rise index={3} fill><TimetableHealth timetable={timetable} totals={totals} /></Rise>
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Rise index={4}><Section title="Weekly lecture activity"><ActivityTrend weekly={overview.weekly} today={today} /></Section></Rise>
        <Rise index={5}><ComparisonSection sections={overview.sections} departments={options.departments} progressHref={progressHref} /></Rise>
      </div>

      <Rise index={6}>
        <Section title={`Are all sections ready? (${timetable.sections - notReady.length} of ${timetable.sections})`}>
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
      </Rise>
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
    </div>
  );
}
