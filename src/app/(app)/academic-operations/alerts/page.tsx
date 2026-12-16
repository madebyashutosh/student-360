import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { BellRing } from "lucide-react";
import { AlertConfigForm } from "@/components/academic-operations/alert-config-form";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { HealthBadge, Section } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getAlertConfig, getFilterOptions, getOverview } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Alerts · Lecture Planning · Student 360" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const [overview, options, config] = await Promise.all([getOverview(actor, filter), getFilterOptions(actor), getAlertConfig(actor)]);
  const rank = { CRITICAL: 0, ATTENTION: 1, NOT_SCHEDULED: 2, NOT_PLANNED: 3, ON_TRACK: 4 } as const;
  const flagged = overview.subjects
    .filter((s) => s.health.status !== "ON_TRACK" || s.progress.overdueUnmarked > 0 || (s.attendance?.below ?? 0) > 0)
    .sort((a, b) => rank[a.health.status] - rank[b.health.status]);

  return (
    <>
      <PageHeader
        title="Alerts"
        description="Subjects that are behind schedule, have unmarked lectures or students near the attendance threshold."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Alerts" }]}
        actions={<HelpHint to="aoAlerts" />}
      />
      <OpsFilters options={options} keys={["academicYear", "dept", "program", "section", "semester", "faculty"]} />
      {flagged.length === 0 ? (
        <EmptyState icon={BellRing} title="No alerts" description="Every subject in this selection is on track." />
      ) : (
        <Section title={`${flagged.length} subject(s) flagged`}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Section</TableHead>
                  <TableHead>Faculty</TableHead>
                  <TableHead title="Schedule pace: completed lectures against the lectures due by the schedule">Schedule pace</TableHead>
                  <TableHead className="text-right">Behind (points)</TableHead>
                  <TableHead className="text-right">Remaining</TableHead>
                  <TableHead className="text-right">Unmarked</TableHead>
                  <TableHead>Why</TableHead>
                  <TableHead className="text-right">Attendance risk</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {flagged.map((s) => (
                  <TableRow key={s.planId}>
                    <TableCell className="max-w-56 truncate"><span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}</TableCell>
                    <TableCell className="whitespace-nowrap">{s.programLabel} · Section {s.sectionName}</TableCell>
                    <TableCell className="max-w-40 truncate">{s.facultyName}</TableCell>
                    <TableCell><HealthBadge status={s.health.status} /></TableCell>
                    <TableCell className="text-right tabular-nums">{s.health.behindPercent}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.progress.total.pending}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.progress.overdueUnmarked}</TableCell>
                    <TableCell className="max-w-80 text-xs text-muted-foreground">{s.health.reasons.join("; ") || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums text-xs">
                      {s.attendance && s.attendance.evaluated > 0 ? `${s.attendance.below} below · ${s.attendance.approaching} near${s.attendance.threshold !== null ? ` (${s.attendance.threshold}%)` : ""}` : "—"}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      )}
      <Section title="Alert thresholds">
        <AlertConfigForm departments={options.departments} initial={config} canEdit={caps.manage} />
      </Section>
      <HelpReferences actor={actor} to={["aoAlerts", "aoThresholds", "aoPaceStatus", "aoProgress"]} />
    </>
  );
}
