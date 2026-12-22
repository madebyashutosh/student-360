import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { AttendanceImportWizard } from "@/components/attendance/attendance-import-wizard";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { redirect } from "next/navigation";
import { requireModulePage } from "@/modules/access";
import { isTeacherOnly } from "@/modules/attendance";
import { getAttendanceOptions } from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance import · Student 360" };

export default async function AttendanceImportPage() {
  const actor = await requireModulePage("attendance", "CREATE");
  // Teachers work from their own classes only; the institution-wide screens are not for them.
  if (isTeacherOnly(actor)) redirect("/attendance");
  const header = (
    <PageHeader
      title="Bulk attendance import"
      description="Upload completed sessions from Excel or CSV. Check the file first; nothing is saved until you confirm."
      breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Bulk import" }]}
      actions={<HelpHint to="attendanceImport" />}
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
        <EmptyState icon={ShieldAlert} title="You cannot import attendance" description="Imports are available to faculty for their assigned subjects, and to administrators." />
      </>
    );
  }
  return (
    <>
      {header}
      <AttendanceImportWizard options={options} />
    </>
  );
}
