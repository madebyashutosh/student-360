import { ShieldAlert } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { AppError } from "@/lib/errors/app-error";
import { getStudentAttendance } from "@/modules/attendance";
import { StudentAttendanceView } from "./student-attendance-view";

/** Loads one student's attendance through the service layer (which authorizes) and renders it. */
export async function StudentAttendanceSection({ actor, studentId }: { actor: Parameters<typeof getStudentAttendance>[0]; studentId: string }) {
  const record = await getStudentAttendance(actor, studentId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 403) return null;
    throw err;
  });
  if (!record) {
    return <EmptyState icon={ShieldAlert} title="Attendance is not available to you" description="You can see this student's profile, but not their attendance." />;
  }
  return <StudentAttendanceView record={record} />;
}
