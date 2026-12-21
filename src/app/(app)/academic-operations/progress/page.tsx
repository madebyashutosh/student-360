import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HelpLabel, SCHEDULE_PACE_HELP } from "@/components/academic-operations/help-label";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters, type OpsFilterKey } from "@/components/academic-operations/ops-filters";
import { HealthBadge, Section, StatGrid, TimetableStateBadge, percent } from "@/components/academic-operations/ops-ui";
import { ActivityTrend } from "@/components/academic-operations/overview/activity-trend";
import { HealthSplit, TypeSplit } from "@/components/academic-operations/progress-charts";
import { FacultyProgressTable, SectionProgressTable, SubjectProgressTable } from "@/components/academic-operations/progress-tables";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { requireModulePage } from "@/modules/access";
import { getFilterOptions, getProgressReport, pageSchema } from "@/modules/academic-operations";
import { getCaps } from "../caps";
import { resolveReportFilter } from "../period";

export const metadata: Metadata = { title: "Progress · Lecture Planning · Student 360" };

export default async function ProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  // Progress is a staff report; students see their own timetable.
  if (!caps.staff) redirect("/academic-operations/timetable");
  const raw = await searchParams;
  const options = await getFilterOptions(actor);
  const { filter, defaults } = resolveReportFilter(raw, options);
  const { page } = pageSchema.parse({ page: raw.page });
  const report = await getProgressReport(actor, filter, { sectionId: filter.section, page });
  const { totals } = report;
  const keys: OpsFilterKey[] = caps.facultyOnly ? ["academicYear", "semester", "section", "subject"] : ["academicYear", "semester", "dept", "program", "section", "subject", "faculty"];
  const query = (patch: Record<string, string | undefined>) => {
    const q = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v && k !== "page" ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(patch)) {
      if (v) q.set(k, v);
      else q.delete(k);
    }
    return `/academic-operations/progress?${q}`;
  };
  const sectionHref = (s: { sectionId: string; academicYear: string; semester: number }) => query({ section: s.sectionId, academicYear: s.academicYear, semester: String(s.semester) });
  const pageCount = Math.ceil(report.total / report.pageSize);
  const drilled = report.level === "SUBJECTS";

  return (
    <>
      <PageHeader
        title="Progress"
        description="Required, scheduled and completed lectures by section, then by subject. Extra classes are shown apart and never count towards the requirement."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Progress", href: drilled ? query({ section: undefined }) : undefined }, ...(drilled && report.section ? [{ label: `Section ${report.section.sectionName}` }] : [])]}
        actions={<HelpHint to="aoProgress" />}
      />
      <OpsFilters options={options} keys={keys} defaults={defaults} />
      {totals.plans === 0 && report.total === 0 ? (
        <EmptyState icon={BarChart3} title="No progress to show" description="Progress appears once a lecture plan exists for the selected subjects." />
      ) : (
        <>
          {drilled && report.section && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border bg-card px-4 py-2 text-sm">
              <Link href={query({ section: undefined })} className="text-informational hover:underline">All sections</Link>
              <span className="font-medium">Section {report.section.sectionName} · {report.section.programLabel}</span>
              <span className="text-muted-foreground">{report.section.academicYear} · Semester {report.section.semester}</span>
              <span className="inline-flex items-center gap-1.5"><HelpLabel label="Schedule pace" help={SCHEDULE_PACE_HELP} className="text-xs text-muted-foreground" /><HealthBadge status={report.section.health.status} /></span>
              <TimetableStateBadge state={report.section.timetable} />
              <span className="text-xs text-muted-foreground">{percent(report.section.completionPercent)} done · {percent(report.section.expectedPercent)} expected</span>
            </div>
          )}
          <StatGrid
            stats={[
              { label: "Required scheduled", value: `${totals.scheduled.toLocaleString()} / ${totals.required.toLocaleString()}`, hint: `${totals.unscheduled} unscheduled` },
              { label: "Required completed", value: totals.completed.toLocaleString(), hint: "Conducted required lectures" },
              { label: "Pending", value: totals.pending.toLocaleString(), hint: "Required minus completed" },
              { label: "Extra scheduled", value: totals.extraScheduled.toLocaleString(), hint: "Held outside the plan" },
              { label: "Extra completed", value: totals.extraCompleted.toLocaleString(), hint: "Never reduces pending" },
              { label: "Cancelled / not conducted", value: `${totals.cancelledClasses} / ${totals.notConductedClasses}`, hint: "Required and extra" },
            ]}
          />
          {/* The trend always gets a wide area: beside the pace panel when unfiltered, on its own row under the panels when a section is open. */}
          <div className={drilled ? "space-y-4" : "grid items-start gap-4 lg:grid-cols-3"}>
            {drilled ? (
              <div className="grid gap-4 md:grid-cols-2">
                <Section title="Theory and practical"><TypeSplit subjects={report.subjects} /></Section>
                <Section title="Schedule pace by subject"><HealthSplit totals={totals} /></Section>
              </div>
            ) : (
              <Section title="Schedule pace by subject"><HealthSplit totals={totals} /></Section>
            )}
            <Section title="Weekly trend" className={drilled ? "" : "lg:col-span-2"}><ActivityTrend weekly={report.weekly} today={new Date().toISOString().slice(0, 10)} /></Section>
          </div>
          <Section title={drilled ? `Subject-wise progress (${report.total})` : `Section-wise progress (${report.total})`}>
            <div className="overflow-x-auto">
              {drilled ? <SubjectProgressTable subjects={report.subjects} linkPlans syllabusLinks /> : <SectionProgressTable sections={report.sections} hrefFor={sectionHref} />}
            </div>
            <Pager page={report.page} pageCount={pageCount} total={report.total} pathname="/academic-operations/progress" params={raw} />
          </Section>
          {!drilled && report.faculty.length > 1 && (
            <Section title={`Faculty-wise progress (${report.faculty.length})`}>
              <div className="overflow-x-auto"><FacultyProgressTable faculty={report.faculty} /></div>
            </Section>
          )}
          {report.attendanceTruncated && <p className="text-xs text-muted-foreground">The attendance report was too large to read in full, so attendance risk may be incomplete. Narrow the selection by department, program or section.</p>}
        </>
      )}
      <HelpReferences actor={actor} to={["aoProgress", "aoPaceStatus", "aoThresholds", "aoTimetable"]} />
    </>
  );
}
