import type { Metadata } from "next";
import { ShieldAlert } from "lucide-react";
import { AttendanceSettings } from "@/components/attendance/attendance-settings";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { requireModulePage } from "@/modules/access";
import { getAttendanceOptions, listAssignments, listFaculty, listThresholds } from "@/modules/attendance";

export const metadata: Metadata = { title: "Attendance settings · Student 360" };

export default async function AttendanceSettingsPage() {
  const actor = await requireModulePage("attendance", "MANAGE");
  const header = (
    <PageHeader
      title="Thresholds & assignments"
      description="Set the attendance required for eligibility and decide which faculty record which subjects."
      breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "Thresholds & assignments" }]}
      actions={<HelpHint to="attendanceEligibility" />}
    />
  );
  const data = await Promise.all([
    getAttendanceOptions(actor),
    listThresholds(actor, { history: true }),
    listAssignments(actor),
    listFaculty(actor),
  ]).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!data) {
    return (
      <>
        {header}
        <EmptyState icon={ShieldAlert} title="You cannot manage attendance settings" description="Thresholds and faculty assignments are managed by administrators." />
      </>
    );
  }
  const [options, thresholds, assignments, faculty] = data;
  return (
    <>
      {header}
      <AttendanceSettings options={options} thresholds={thresholds} assignments={assignments} faculty={faculty} />
    </>
  );
}
