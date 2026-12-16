import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { BarChart3 } from "lucide-react";
import { HealthSplit, RequiredVsCompleted, TypeSplit, WeeklyTrend } from "@/components/academic-operations/progress-charts";
import { SubjectProgressTable } from "@/components/academic-operations/progress-tables";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Section, StatGrid } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getFilterOptions, getOverview } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Progress · Lecture Planning · Student 360" };

export default async function ProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const [overview, options] = await Promise.all([getOverview(actor, filter), getFilterOptions(actor)]);
  const { totals } = overview;
  const filterKeys = caps.staff ? (["academicYear", "dept", "program", "section", "semester", "subject", "faculty"] as const) : (["subject"] as const);

  return (
    <>
      <PageHeader
        title="Progress"
        description="Required, scheduled and completed lectures. Extra classes are tracked apart and never count towards the requirement."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Progress" }]}
        actions={<HelpHint to="aoProgress" />}
      />
      <OpsFilters options={options} keys={[...filterKeys]} />
      {totals.plans === 0 ? (
        <EmptyState icon={BarChart3} title="No progress to show" description="Progress appears once a lecture plan exists for the selected subjects." />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Required", value: totals.required.toLocaleString(), hint: "Planned sessions" },
              { label: "Scheduled", value: totals.scheduled.toLocaleString(), hint: "Required with a live slot" },
              { label: "Completed", value: totals.completed.toLocaleString(), hint: "Required, conducted" },
              { label: "Pending", value: totals.pending.toLocaleString(), hint: "Required minus completed" },
              { label: "Extra completed", value: totals.extraCompleted.toLocaleString(), hint: "Supplementary only" },
              { label: "Cancelled", value: totals.cancelled.toLocaleString(), hint: "Cancelled or not conducted" },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-3">
            <Section title="Theory and practical" className="lg:col-span-1"><TypeSplit subjects={overview.subjects} /></Section>
            {caps.staff && <Section title="Schedule pace distribution" className="lg:col-span-1"><HealthSplit totals={totals} /></Section>}
            <Section title="Weekly trend" className={caps.staff ? "lg:col-span-1" : "lg:col-span-2"}><WeeklyTrend weekly={overview.weekly} /></Section>
          </div>
          <Section title="Required vs completed by subject"><RequiredVsCompleted subjects={overview.subjects} /></Section>
          <Section title="Subject-wise progress">
            <div className="overflow-x-auto"><SubjectProgressTable subjects={overview.subjects} /></div>
          </Section>
        </>
      )}
      <HelpReferences actor={actor} to={["aoProgress", "aoPaceStatus", "aoAlerts", "aoExtra"]} />
    </>
  );
}
