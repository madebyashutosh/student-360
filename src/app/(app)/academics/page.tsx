import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PANEL, Rise } from "@/components/academic-operations/overview/motion";
import { AcademicFilters } from "@/components/academics/academic-filters";
import { KpiRow, PerformanceSummary, ResultsPanel, SemesterTable } from "@/components/academics/overview/overview-dashboard";
import { ReferencesPanel } from "@/components/academics/overview/references-panel";
import { SemesterChart } from "@/components/academics/overview/semester-chart";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { getAreaReferences } from "@/modules/references";
import { requireModulePage } from "@/modules/access";
import { academicFilterSchema, getAcademicDashboard, getAcademicFilterOptions } from "@/modules/academics";

export const metadata: Metadata = { title: "Academic Records · Student 360" };

export default async function AcademicsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academics", "VIEW");
  // A student has no dashboard; send them to their own academic record.
  if (actor.roles.every((r) => r === "STUDENT")) redirect(`/students/${actor.userId}?tab=academics`);

  const filters = academicFilterSchema.parse(await searchParams);
  const [dashboard, options] = await Promise.all([getAcademicDashboard(actor, filters), getAcademicFilterOptions(actor)]);

  const references = await getAreaReferences(actor, "academics");

  return (
    <>
      <PageHeader
        title="Academic Records"
        description="Published results, SGPA / CGPA and backlogs across the students you are responsible for."
        breadcrumbs={[{ label: "Academic Records" }]}
        actions={<HelpHint to="academicsOverview" />}
      />
      <AcademicFilters options={options} />
      <Rise index={0}><KpiRow d={dashboard} /></Rise>
      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Rise index={1} className="xl:col-span-2">
          <section className={PANEL} aria-labelledby="sem-perf">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
              <h2 id="sem-perf" className="text-sm font-semibold">Academic performance by semester</h2>
              <p className="text-xs text-muted-foreground">Published results only</p>
            </div>
            {dashboard.semesters.length === 0 ? <p className="px-4 py-10 text-center text-sm text-muted-foreground">No published results for this selection.</p> : <SemesterChart semesters={dashboard.semesters} />}
            <PerformanceSummary semesters={dashboard.semesters} />
          </section>
        </Rise>
        <Rise index={2}><ResultsPanel d={dashboard} /></Rise>
      </div>
      <Rise index={3}>
        <section className={PANEL} aria-labelledby="sem-table">
          <h2 id="sem-table" className="border-b px-4 py-2.5 text-sm font-semibold">Semester-wise performance</h2>
          {dashboard.semesters.length === 0 ? <p className="px-4 py-6 text-center text-sm text-muted-foreground">No data</p> : <SemesterTable semesters={dashboard.semesters} />}
        </section>
      </Rise>
      <Rise index={4}><ReferencesPanel groups={references.groups} /></Rise>

    </>
  );
}
