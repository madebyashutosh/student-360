import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { ClipboardList } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChangesTable, SubjectProgressTable } from "@/components/academic-operations/progress-tables";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { HealthBadge, Section, StatGrid } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getFilterOptions, getOverview } from "@/modules/academic-operations";
import { getCaps } from "./caps";

export const metadata: Metadata = { title: "Academic Operations · Student 360" };

export default async function AcademicOperationsOverview({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  if (!caps.staff) redirect("/academic-operations/timetable");

  const filter = filterSchema.parse(await searchParams);
  const [overview, options] = await Promise.all([getOverview(actor, filter), getFilterOptions(actor)]);
  const { totals } = overview;
  const flagged = overview.subjects.filter((s) => s.health.status === "CRITICAL" || s.health.status === "ATTENTION");
  const unmarked = overview.subjects.reduce((n, s) => n + s.progress.overdueUnmarked, 0);

  return (
    <>
      <PageHeader
        title="Lecture Planning"
        description="Lecture requirements, schedule changes and schedule pace across the subjects in your scope."
        breadcrumbs={[{ label: "Lecture Planning" }]}
        actions={<HelpHint to="aoOverview" />}
      />
      <OpsFilters options={options} keys={["academicYear", "dept", "program", "section", "semester", "subject", "faculty"]} />
      {totals.plans === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No lecture plans yet"
          description="Create a lecture plan for a subject and section, then generate the timetable from the semester calendar."
          action={caps.manage ? <Link href="/academic-operations/plans" className="text-sm font-medium text-informational hover:underline">Go to lecture plans</Link> : undefined}
        />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Required lectures", value: totals.required.toLocaleString(), hint: `${totals.plans} plan(s)` },
              { label: "Scheduled", value: totals.scheduled.toLocaleString(), hint: "Required with a live slot" },
              { label: "Completed", value: totals.completed.toLocaleString(), hint: "Required, conducted" },
              { label: "Pending", value: totals.pending.toLocaleString(), hint: "Required minus completed" },
              { label: "Extra completed", value: totals.extraCompleted.toLocaleString(), hint: "Not counted as required" },
              { label: "Cancelled", value: totals.cancelled.toLocaleString(), hint: "Required lecture records" },
            ]}
          />
          {(totals.critical > 0 || totals.attention > 0 || unmarked > 0) && (
            <div className="grid gap-3 lg:grid-cols-2">
              {totals.critical > 0 && (
                <Alert variant="destructive">
                  <AlertTitle>{totals.critical} subject(s) are critical</AlertTitle>
                  <AlertDescription>They are well behind schedule, have too many cancellations, or may not fit in the remaining slots.</AlertDescription>
                </Alert>
              )}
              {totals.attention > 0 && (
                <Alert variant="warning">
                  <AlertTitle>{totals.attention} subject(s) need attention</AlertTitle>
                  <AlertDescription>Completion is trailing the schedule or required lectures are not yet scheduled.</AlertDescription>
                </Alert>
              )}
              {unmarked > 0 && (
                <Alert variant="info">
                  <AlertTitle>{unmarked} past lecture(s) are not marked yet</AlertTitle>
                  <AlertDescription>Faculty should record these as completed or not conducted so progress stays accurate.</AlertDescription>
                </Alert>
              )}
            </div>
          )}
          {flagged.length > 0 && (
            <Section title="Schedule pace alerts" actions={<Link href="/academic-operations/alerts" className="text-xs text-informational hover:underline">All alerts</Link>}>
              <ul className="divide-y">
                {flagged.slice(0, 6).map((s) => (
                  <li key={s.planId} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm">
                    <HealthBadge status={s.health.status} />
                    <span className="font-medium"><span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName} · {s.sectionName}</span>
                    <span className="min-w-0 truncate text-muted-foreground">{s.health.reasons.join("; ")}</span>
                  </li>
                ))}
              </ul>
            </Section>
          )}
          <Section title="Subject progress" actions={<Link href="/academic-operations/progress" className="text-xs text-informational hover:underline">Charts</Link>}>
            <div className="overflow-x-auto">
              <SubjectProgressTable subjects={overview.subjects} linkPlans />
            </div>
          </Section>
          <Section title="Recent schedule changes" actions={<Link href="/academic-operations/changes" className="text-xs text-informational hover:underline">Full history</Link>}>
            {overview.recentChanges.length === 0 ? (
              <p className="px-4 py-6 text-center text-sm text-muted-foreground">No schedule changes recorded yet.</p>
            ) : (
              <div className="overflow-x-auto"><ChangesTable changes={overview.recentChanges.slice(0, 6)} /></div>
            )}
          </Section>
        </>
      )}
      <HelpReferences actor={actor} to={["aoOverview", "aoPaceStatus", "aoPlans", "aoCalendar", "aoTimetable", "aoAlerts", "aoChanges"]} />
    </>
  );
}
