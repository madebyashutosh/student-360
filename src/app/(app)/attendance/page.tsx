import type { Metadata } from "next";
import { Download } from "lucide-react";
import { redirect } from "next/navigation";
import { Rise } from "@/components/academic-operations/overview/motion";
import { AttendanceFilters } from "@/components/attendance/attendance-filters";
import { AttentionPanel, EligibilityPanel, KpiRow } from "@/components/attendance/dashboard/dashboard-panels";
import { SubjectOverview } from "@/components/attendance/dashboard/subject-overview";
import { ReferencesPanel } from "@/components/academics/overview/references-panel";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getAreaReferences } from "@/modules/references";
import { requireModulePage } from "@/modules/access";
import { attendanceFilterSchema, getAttendanceDashboard, getAttendanceFilterOptions, isTeacherOnly } from "@/modules/attendance";
import { TeacherHome } from "./teacher-home";

export const metadata: Metadata = { title: "Attendance · Student 360" };

/** The eligibility screen on the current selection, narrowed to one subject. */
const withSubject = (query: string, subjectId: string) => {
  const q = new URLSearchParams(query);
  q.set("subject", subjectId);
  return `/attendance/eligibility?${q}`;
};

export default async function AttendancePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  // A student has no dashboard; send them to their own attendance.
  if (actor.roles.every((r) => r === "STUDENT")) redirect(`/attendance/students/${actor.userId}`);

  // Teachers get their own classes, not the institutional dashboard.
  if (isTeacherOnly(actor)) return <TeacherHome actor={actor} params={await searchParams} />;

  const filters = attendanceFilterSchema.parse(await searchParams);
  const [dashboard, options] = await Promise.all([getAttendanceDashboard(actor, filters), getAttendanceFilterOptions(actor)]);
  // The page's own filters, carried into links so Details and Eligibility open on the same selection.
  const filterQuery = new URLSearchParams(Object.entries(filters).flatMap(([k, v]) => (v !== undefined && k !== "status" ? [[k, String(v)]] : []))).toString();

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
          <AlertTitle>Showing part of these students</AlertTitle>
          <AlertDescription>The selection is very large. Narrow it with the filters above to see exact figures.</AlertDescription>
        </Alert>
      )}
      <Rise index={0}><KpiRow d={dashboard} /></Rise>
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
        <>
          <div className="grid items-start gap-4 lg:grid-cols-3">
            <Rise index={1}><EligibilityPanel d={dashboard} filterQuery={filterQuery} /></Rise>
            <Rise index={2} className="lg:col-span-2"><AttentionPanel d={dashboard} linkFor={(id) => withSubject(filterQuery, id)} /></Rise>
          </div>
          <Rise index={3}><SubjectOverview subjects={dashboard.subjectStats} linkBase={filterQuery} /></Rise>
        </>
      )}
      <Rise index={4}><ReferencesPanel groups={references.groups} /></Rise>

    </>
  );
}
