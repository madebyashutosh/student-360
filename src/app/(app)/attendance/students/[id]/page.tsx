import type { Metadata } from "next";
import { StudentAttendanceSection } from "@/components/attendance/student-attendance-section";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";

export const metadata: Metadata = { title: "Student attendance · Student 360" };

export default async function StudentAttendancePage({ params }: { params: Promise<{ id: string }> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  const { id } = await params;
  const own = actor.userId === id;
  return (
    <>
      <PageHeader
        title={own ? "My attendance" : "Student attendance"}
        description="Semester-wise and subject-wise attendance, with the threshold that applies and the resulting eligibility."
        breadcrumbs={own ? [{ label: "My attendance" }] : [{ label: "Attendance", href: "/attendance" }, { label: "Student" }]}
        actions={<HelpHint to="attendanceStudent" />}
      />
      <StudentAttendanceSection actor={actor} studentId={id} />
    </>
  );
}
