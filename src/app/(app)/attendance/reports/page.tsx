import type { Metadata } from "next";
import { BarChart3, Download } from "lucide-react";
import Link from "next/link";
import { AttendanceFilters } from "@/components/attendance/attendance-filters";
import { formatPercent } from "@/components/attendance/attendance-ui";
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
import { getAttendanceFilterOptions, getAttendanceReport, reportQuerySchema } from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance reports · Student 360" };

const GROUPS = [
  { id: "section", label: "Section-wise" },
  { id: "program", label: "Program-wise" },
  { id: "semester", label: "Semester-wise" },
  { id: "subject", label: "Subject-wise" },
] as const;

export default async function AttendanceReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  // Teachers work from their own classes only; the institution-wide screens are not for them.
  if (isTeacherOnly(actor)) redirect("/attendance");
  const raw = await searchParams;
  const { groupBy, format: _format, ...filters } = reportQuerySchema.parse({ ...raw, format: "json" });
  void _format;
  const [report, options, canExport] = await Promise.all([
    getAttendanceReport(actor, filters, groupBy),
    getAttendanceFilterOptions(actor),
    canAccessModule(actor, "attendance", "EXPORT"),
  ]);
  const query = (extra: Record<string, string>) =>
    new URLSearchParams({ ...Object.fromEntries(Object.entries(raw).filter((e): e is [string, string] => typeof e[1] === "string")), ...extra }).toString();

  return (
    <>
      <PageHeader
        title="Attendance reports"
        description="Attendance and eligibility grouped by section, program, semester or subject."
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Reports" }]}
        actions={
          <div className="flex items-center gap-3">
            {canExport && (
              <Button variant="outline" size="sm" asChild>
                <a href={`/api/v1/attendance/reports?${query({ format: "csv", groupBy })}`} download><Download /> Export CSV</a>
              </Button>
            )}
            <HelpHint to="attendanceReports" />
          </div>
        }
      />
      <AttendanceFilters options={options} />
      <nav aria-label="Group report by" className="flex gap-1">
        {GROUPS.map((g) => (
          <Link
            key={g.id}
            href={`/attendance/reports?${query({ groupBy: g.id })}`}
            aria-current={groupBy === g.id ? "page" : undefined}
            className={cn("rounded-md border px-3 py-1 text-sm", groupBy === g.id ? "border-informational bg-informational/10 text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {g.label}
          </Link>
        ))}
      </nav>
      {report.truncated && (
        <Alert variant="warning">
          <AlertTitle>Showing part of these students</AlertTitle>
          <AlertDescription>The selection is very large. Narrow it with the filters to see exact figures.</AlertDescription>
        </Alert>
      )}
      {report.rows.length === 0 ? (
        <EmptyState icon={BarChart3} title="Nothing to report yet" description="Reports fill in once students are allocated subjects and sessions are submitted." />
      ) : (
        <section className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{GROUPS.find((g) => g.id === groupBy)?.label.replace("-wise", "")}</TableHead>
                <TableHead className="text-right">Students</TableHead>
                <TableHead className="text-right">Attended / conducted</TableHead>
                <TableHead className="text-right">Attendance</TableHead>
                <TableHead className="text-right">Eligible</TableHead>
                <TableHead className="text-right">Below threshold</TableHead>
                <TableHead className="text-right">Not evaluated</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.rows.map((r) => (
                <TableRow key={r.group}>
                  <TableCell className="max-w-64 truncate">{r.group}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.students}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.attended} / {r.conducted}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPercent(r.percent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.eligible}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.below}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.notEvaluated}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </>
  );
}
