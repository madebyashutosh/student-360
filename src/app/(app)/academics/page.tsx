import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AcademicFilters } from "@/components/academics/academic-filters";
import { BarChart } from "@/components/academics/trend-charts";
import { HelpHint } from "@/components/shared/help-hint";
import { EntityReferences } from "@/components/shared/entity-references";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAreaReferences } from "@/modules/references";
import { requireModulePage } from "@/modules/access";
import { academicFilterSchema, getAcademicDashboard, getAcademicFilterOptions } from "@/modules/academics";

export const metadata: Metadata = { title: "Academic Records · Student 360" };

export default async function AcademicsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academics", "VIEW");
  // A student has no cohort dashboard; send them to their own academic record.
  if (actor.roles.every((r) => r === "STUDENT")) redirect(`/students/${actor.userId}?tab=academics`);

  const filters = academicFilterSchema.parse(await searchParams);
  const [dashboard, options] = await Promise.all([getAcademicDashboard(actor, filters), getAcademicFilterOptions(actor)]);

  const stats = [
    { label: "Total students", value: dashboard.totalStudents.toLocaleString(), hint: "In the selected cohort" },
    { label: "With published results", value: dashboard.withPublishedResults.toLocaleString(), hint: "At least one published result" },
    { label: "With active backlogs", value: dashboard.withActiveBacklogs.toLocaleString(), hint: "Latest attempt failed" },
    { label: "Average SGPA", value: dashboard.averageSgpa?.toFixed(2) ?? "—", hint: "Latest SGPA per student" },
    { label: "Average CGPA", value: dashboard.averageCgpa?.toFixed(2) ?? "—", hint: "Credit-weighted per student" },
  ];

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
      <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{s.value}</dd>
            <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
          </div>
        ))}
      </dl>
      {dashboard.pendingDrafts > 0 && (
        <p className="text-sm text-muted-foreground">{dashboard.pendingDrafts.toLocaleString()} unpublished (draft) result(s) are waiting for review. They are not counted above.</p>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Average SGPA by semester</h2>
          <div className="p-4">
            {dashboard.semesters.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">No published results for this selection.</p>
            ) : (
              <BarChart title="Average SGPA by semester" max={10} items={dashboard.semesters.map((s) => ({ label: `S${s.semester}`, value: s.averageSgpa }))} />
            )}
          </div>
        </section>
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Semester-wise performance</h2>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Semester</TableHead><TableHead className="text-right">Students</TableHead><TableHead className="text-right">Avg SGPA</TableHead><TableHead className="text-right">Pass rate</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {dashboard.semesters.map((s) => (
                <TableRow key={s.semester}>
                  <TableCell>Semester {s.semester}</TableCell>
                  <TableCell className="text-right">{s.students}</TableCell>
                  <TableCell className="text-right">{s.averageSgpa?.toFixed(2) ?? "—"}</TableCell>
                  <TableCell className="text-right">{s.passRate === null ? "—" : `${s.passRate}%`}</TableCell>
                </TableRow>
              ))}
              {dashboard.semesters.length === 0 && (
                <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No data</TableCell></TableRow>
              )}
            </TableBody>
          </Table>
        </section>
      </div>
      <EntityReferences groups={references.groups} />
    </>
  );
}
