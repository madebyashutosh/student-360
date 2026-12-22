import type { Metadata } from "next";
import { Download, UserCheck } from "lucide-react";
import Link from "next/link";
import { AttendanceFilters } from "@/components/attendance/attendance-filters";
import { EligibilityBadge, REASON_TEXT, formatPercent } from "@/components/attendance/attendance-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { redirect } from "next/navigation";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { isTeacherOnly } from "@/modules/attendance";
import { ELIGIBILITY_LABELS, ELIGIBILITY_STATUSES, attendanceFilterSchema, getAttendanceFilterOptions, getEligibilityReport } from "@/modules/attendance";

export const metadata: Metadata = { title: "Eligibility · Student 360" };

const DISPLAY_LIMIT = 300;

export default async function EligibilityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  // Teachers work from their own classes only; the institution-wide screens are not for them.
  if (isTeacherOnly(actor)) redirect("/attendance");
  const raw = await searchParams;
  const view = raw.view === "semester" ? "semester" : "subject";
  const filters = attendanceFilterSchema.parse(raw);
  const [report, options, canExport] = await Promise.all([
    getEligibilityReport(actor, filters, view),
    getAttendanceFilterOptions(actor),
    canAccessModule(actor, "attendance", "EXPORT"),
  ]);

  const query = (extra: Record<string, string>) =>
    new URLSearchParams({ ...Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")), ...extra }).toString();
  const shown = report.rows.slice(0, DISPLAY_LIMIT);

  return (
    <>
      <PageHeader
        title="Eligibility"
        description="Students who are eligible, below the attendance threshold, or not yet evaluated."
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Eligibility" }]}
        actions={
          <div className="flex items-center gap-3">
            {canExport && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/v1/attendance/eligibility?${query({ format: "csv", view })}`} download><Download /> Export CSV</a>
              </Button>
            )}
            <HelpHint to="attendanceEligibility" />
          </div>
        }
      />
      <AttendanceFilters options={options} withStatus />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <nav aria-label="Eligibility view" className="flex gap-1">
          {(["subject", "semester"] as const).map((v) => (
            <Link
              key={v}
              href={`/attendance/eligibility?${query({ view: v })}`}
              aria-current={view === v ? "page" : undefined}
              className={cn("rounded-md border px-3 py-1 text-sm", view === v ? "border-informational bg-informational/10 text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              {v === "subject" ? "Subject-wise" : "Semester-wise"}
            </Link>
          ))}
        </nav>
        <ul className="flex flex-wrap gap-4 text-sm">
          {ELIGIBILITY_STATUSES.map((s) => (
            <li key={s}><span className="text-muted-foreground">{ELIGIBILITY_LABELS[s]}:</span> <span className="font-semibold tabular-nums">{report.counts[s].toLocaleString()}</span></li>
          ))}
        </ul>
      </div>
      {report.truncated && (
        <Alert variant="warning">
          <AlertTitle>Showing part of these students</AlertTitle>
          <AlertDescription>The selection is very large. Narrow it with the filters to see every student.</AlertDescription>
        </Alert>
      )}
      {report.rows.length === 0 ? (
        <EmptyState icon={UserCheck} title="No students match" description="Change the filters, or allocate subjects to students under Academic Records so they can be tracked." />
      ) : (
        <section className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Student</TableHead>
                <TableHead>Section</TableHead>
                <TableHead>{view === "subject" ? "Subject" : "Semester"}</TableHead>
                <TableHead className="text-right">Attended / conducted</TableHead>
                <TableHead className="text-right">Attendance</TableHead>
                <TableHead className="text-right">Required</TableHead>
                <TableHead>Eligibility</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((r) => (
                <TableRow key={`${r.studentId}:${r.subjectId ?? r.semester}`}>
                  <TableCell className="max-w-56">
                    <Link href={`/attendance/students/${r.studentId}`} className="block truncate hover:underline">{r.name}</Link>
                    <span className="font-mono text-xs text-muted-foreground">{r.institutionalId ?? "—"}</span>
                  </TableCell>
                  <TableCell>{r.section ? `Section ${r.section} · ${r.program ?? ""} ${r.admissionYear}` : "—"}</TableCell>
                  <TableCell>{view === "subject" ? <span className="font-mono text-xs">{r.subjectCode}</span> : `Semester ${r.semester}`}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.attended} / {r.conducted}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPercent(r.percent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.threshold === null ? "—" : `${r.threshold}%`}</TableCell>
                  <TableCell>
                    <EligibilityBadge status={r.status} />
                    {r.reason && <span className="ml-2 text-xs text-muted-foreground">{REASON_TEXT[r.reason]}</span>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {report.rows.length > shown.length && (
            <p className="border-t px-4 py-2 text-xs text-muted-foreground">
              Showing the first {shown.length.toLocaleString()} of {report.rows.length.toLocaleString()} rows. Narrow the filters{canExport ? " or export the full list" : ""}.
            </p>
          )}
        </section>
      )}
    </>
  );
}
