import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { AttendanceSettings } from "@/components/attendance/attendance-settings";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { redirect } from "next/navigation";
import { requireModulePage } from "@/modules/access";
import { isTeacherOnly } from "@/modules/attendance";
import { getAttendanceOptions, listThresholds } from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance settings · Student 360" };

export default async function AttendanceSettingsPage() {
  const actor = await requireModulePage("attendance", "MANAGE");
  // Teachers work from their own classes only; the institution-wide screens are not for them.
  if (isTeacherOnly(actor)) redirect("/attendance");
  const header = (
    <PageHeader
      title="Attendance thresholds"
      description="Set the attendance required for eligibility. Faculty assignments are managed in Subject Management."
      breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Thresholds" }]}
      actions={<HelpHint to="attendanceEligibility" />}
    />
  );
  const data = await Promise.all([
    getAttendanceOptions(actor),
    listThresholds(actor, { history: true }),
  ]).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!data) {
    return (
      <>
        {header}
        <EmptyState icon={ShieldAlert} title="You cannot manage attendance settings" description="Attendance thresholds are managed by administrators." />
      </>
    );
  }
  const [options, thresholds] = data;
  return (
    <>
      {header}
      <AttendanceSettings options={options} thresholds={thresholds} />
    </>
  );
}
