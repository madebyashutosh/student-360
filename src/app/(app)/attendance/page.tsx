import type { Metadata } from "next";
import { Download } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { AttendanceFilters } from "@/components/attendance/attendance-filters";
import { EligibilityBadge, formatPercent } from "@/components/attendance/attendance-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { EntityReferences } from "@/components/shared/entity-references";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getAreaReferences } from "@/modules/references";
import { requireModulePage } from "@/modules/access";
import {
  ELIGIBILITY_LABELS,
  ELIGIBILITY_STATUSES,
  attendanceFilterSchema,
  getAttendanceDashboard,
  getAttendanceFilterOptions,
} from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance · Student 360" };

const BAR: Record<(typeof ELIGIBILITY_STATUSES)[number], string> = {
  ELIGIBLE: "bg-success",
  BELOW_THRESHOLD: "bg-destructive",
  NOT_EVALUATED: "bg-muted-foreground/40",
};

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  // A student has no cohort dashboard; send them to their own attendance.
  if (actor.roles.every((r) => r === "STUDENT")) redirect(`/attendance/students/${actor.userId}`);

  const filters = attendanceFilterSchema.parse(await searchParams);
  const [dashboard, options] = await Promise.all([getAttendanceDashboard(actor, filters), getAttendanceFilterOptions(actor)]);
  const evaluated = ELIGIBILITY_STATUSES.reduce((sum, s) => sum + dashboard.counts[s], 0);

  const stats = [
    { label: "Students tracked", value: dashboard.studentsTracked.toLocaleString(), hint: "In the selected cohort" },
    { label: "Subjects", value: dashboard.subjects.toLocaleString(), hint: "With allocated students" },
    { label: "Sessions conducted", value: dashboard.sessionsConducted.toLocaleString(), hint: "Submitted sessions" },
    { label: "Overall attendance", value: formatPercent(dashboard.overallPercent), hint: "Attended ÷ conducted" },
    { label: "Below threshold", value: dashboard.counts.BELOW_THRESHOLD.toLocaleString(), hint: "Student-subject pairs" },
  ];

  const references = await getAreaReferences(actor, "attendance");

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Subject-wise attendance and eligibility for the students you are responsible for."
        breadcrumbs={[{ label: "Attendance" }]}
        actions={<HelpHint to="attendanceOverview" />}
      />
      <AttendanceFilters options={options} />
      {dashboard.truncated && (
        <Alert variant="warning">
          <AlertTitle>Showing part of this cohort</AlertTitle>
          <AlertDescription>The selection is very large. Narrow it with the filters above to see exact figures.</AlertDescription>
        </Alert>
      )}
      <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-3 lg:grid-cols-5 lg:divide-y-0">
        {stats.map((s) => (
          <div key={s.label} className="px-4 py-3">
            <dt className="text-xs text-muted-foreground">{s.label}</dt>
            <dd className="text-2xl font-semibold tabular-nums">{s.value}</dd>
            <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
          </div>
        ))}
      </dl>
      {dashboard.openSessions > 0 && (
        <p className="text-sm text-muted-foreground">
          {dashboard.openSessions.toLocaleString()} session(s) are still open (not submitted). They are not counted in any percentage.
        </p>
      )}
      {dashboard.studentsTracked === 0 ? (
        <EmptyState
          icon={Download}
          title="No students to show"
          description="Students appear here once they are allocated subjects. Check the filters, or allocate subjects under Academic Records."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <section className="rounded-lg border bg-card lg:col-span-1">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Eligibility distribution</h2>
            <div className="space-y-3 p-4">
              <div className="flex h-3 overflow-hidden rounded-md bg-muted" role="img" aria-label="Eligibility distribution">
                {ELIGIBILITY_STATUSES.map((s) => (
                  <div key={s} className={BAR[s]} style={{ width: `${evaluated ? (dashboard.counts[s] / evaluated) * 100 : 0}%` }} />
                ))}
              </div>
              <ul className="space-y-1.5 text-sm">
                {ELIGIBILITY_STATUSES.map((s) => (
                  <li key={s} className="flex items-center justify-between gap-2">
                    <Link href={`/attendance/eligibility?${new URLSearchParams({ ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])), status: s }).toString()}`} className="flex items-center gap-2 hover:underline">
                      <span className={`size-2.5 rounded-sm ${BAR[s]}`} aria-hidden />
                      {ELIGIBILITY_LABELS[s]}
                    </Link>
                    <span className="tabular-nums">{dashboard.counts[s].toLocaleString()}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted-foreground">Counts are per student and subject. Not yet evaluated means no session has been conducted or no threshold applies.</p>
            </div>
          </section>
          <section className="rounded-lg border bg-card lg:col-span-2">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Subject-wise attendance</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead className="text-right">Sessions</TableHead>
                  <TableHead className="text-right">Attendance</TableHead>
                  <TableHead className="text-right">Below threshold</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dashboard.subjectStats.map((s) => (
                  <TableRow key={s.subjectId}>
                    <TableCell className="max-w-64 truncate">
                      <span className="font-mono text-xs">{s.code}</span> {s.name}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{s.sessions}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(s.percent)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {s.evaluated === 0 ? <EligibilityBadge status="NOT_EVALUATED" /> : `${s.below} of ${s.evaluated}`}
                    </TableCell>
                  </TableRow>
                ))}
                {dashboard.subjectStats.length === 0 && (
                  <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No data</TableCell></TableRow>
                )}
              </TableBody>
            </Table>
          </section>
        </div>
      )}
      <EntityReferences groups={references.groups} />
    </>
  );
}
