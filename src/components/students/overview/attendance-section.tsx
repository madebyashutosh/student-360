import { CalendarCheck } from "lucide-react";
import type { Actor } from "@/lib/permissions/types";
import { loadAttendance } from "./loaders";
import { AttendanceBrief } from "./report-card";
import { Quiet, Section } from "./section";

export async function AttendanceSection({ actor, id }: { actor: Actor; id: string }) {
  const record = await loadAttendance(actor, id);
  const href = `/attendance/students/${id}`;
  return (
    <Section id="attendance" icon={CalendarCheck} title="Attendance" href={href} linkLabel="Open attendance records">
      {record ? <AttendanceBrief record={record} href={href} /> : <Quiet>Attendance is not available to you.</Quiet>}
    </Section>
  );
}
