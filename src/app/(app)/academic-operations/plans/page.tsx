import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { ListChecks } from "lucide-react";
import Link from "next/link";
import { CreatePlanDialog } from "@/components/academic-operations/create-plan-dialog";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Section } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getFilterOptions, listPlans } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Lecture plans · Academic Operations · Student 360" };

export default async function PlansPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const [plans, options] = await Promise.all([listPlans(actor, filter), getFilterOptions(actor)]);

  return (
    <>
      <PageHeader
        title="Lecture plans"
        description="The ordered Theory and Practical sessions each subject needs for the semester."
        breadcrumbs={[{ label: "Academic Operations", href: "/academic-operations" }, { label: "Lecture plans" }]}
        actions={<div className="flex items-center gap-3"><HelpHint to="aoPlans" />{caps.manage ? <CreatePlanDialog options={options} /> : null}</div>}
      />
      <OpsFilters options={options} keys={["academicYear", "dept", "batch", "division", "semester", "subject", "faculty"]} />
      {plans.length === 0 ? (
        <EmptyState icon={ListChecks} title="No lecture plans" description={caps.manage ? "Create a plan to define how many Theory and Practical lectures a subject needs." : "No plans match this selection."} />
      ) : (
        <Section title={`${plans.length} plan(s)`}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Batch · division</TableHead>
                  <TableHead>Year · sem</TableHead>
                  <TableHead>Faculty</TableHead>
                  <TableHead className="text-right">Theory (T)</TableHead>
                  <TableHead className="text-right">Practical (P)</TableHead>
                  <TableHead>Scheduling</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plans.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="max-w-64 truncate">
                      <Link href={`/academic-operations/plans/${p.id}`} className="hover:underline">
                        <span className="font-mono text-xs">{p.subjectCode}</span> {p.subjectName}
                      </Link>
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{p.batchName} · {p.divisionName}</TableCell>
                    <TableCell className="whitespace-nowrap">{p.academicYear} · {p.semester}</TableCell>
                    <TableCell className="max-w-40 truncate">{p.facultyName}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.requiredTheory}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.requiredPractical}</TableCell>
                    <TableCell>
                      {p.requiredTheory + p.requiredPractical === 0 ? <StatusBadge status="neutral">No sessions</StatusBadge> : p.unscheduled > 0 ? <StatusBadge status="pending">{p.unscheduled} unscheduled</StatusBadge> : <StatusBadge status="success">Fully scheduled</StatusBadge>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      )}
      <HelpReferences actor={actor} to={["aoPlans", "aoPlanEdits", "aoOverview", "aoTimetable", "aoSchedule"]} />
    </>
  );
}
