import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { AttendanceEntry } from "@/components/attendance/attendance-entry";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { redirect } from "next/navigation";
import { requireModulePage } from "@/modules/access";
import { isTeacherOnly } from "@/modules/attendance";
import { getAttendanceOptions } from "@/modules/attendance";

export const metadata: Metadata = { title: "Mark attendance · Student 360" };

export default async function MarkAttendancePage() {
  const actor = await requireModulePage("attendance", "CREATE");
  // Teachers work from their own classes only; the institution-wide screens are not for them.
  if (isTeacherOnly(actor)) redirect("/attendance");
  const header = (
    <PageHeader
      title="Mark attendance"
      description="Choose the class, mark each student, review and submit. Submitted attendance changes only through recorded corrections."
      breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Mark attendance" }]}
      actions={
        <div className="flex gap-3">
          <HelpHint to="attendanceCorrections" />
          <HelpHint to="attendanceFaculty" />
        </div>
      }
    />
  );
  const options = await getAttendanceOptions(actor).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!options) {
    return (
      <>
        {header}
        <EmptyState icon={ShieldAlert} title="You cannot mark attendance" description="Attendance is recorded by faculty for their assigned subjects, and by administrators." />
      </>
    );
  }
  return (
    <>
      {header}
      <AttendanceEntry options={options} />
    </>
  );
}
