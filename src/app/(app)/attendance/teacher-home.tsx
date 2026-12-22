import { PageHeader } from "@/components/shared/page-header";
import { AttendanceCalendar } from "@/components/attendance/teacher/attendance-calendar";
import { groupByDate, monthRange, pickDate } from "@/components/attendance/teacher/calendar-math";
import { DayClasses } from "@/components/attendance/teacher/day-classes";
import type { Actor } from "@/lib/permissions/types";
import { getTeacherClasses } from "@/modules/attendance";

/** The teacher's landing page: a calendar of their own classes and the selected day's list. */
export async function TeacherHome({ actor, params }: { actor: Actor; params: Record<string, string | undefined> }) {
  const today = new Date().toISOString().slice(0, 10);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(params.month ?? "") ? (params.month as string) : today.slice(0, 7);
  const requested = /^\d{4}-\d{2}-\d{2}$/.test(params.date ?? "") ? params.date : undefined;
  const classes = await getTeacherClasses(actor, monthRange(month));
  const byDate = groupByDate(classes);
  const date = pickDate(month, requested, today, byDate);
  const waiting = classes.filter((c) => c.state === "PENDING" || c.state === "MISSED").length;
  return (
    <>
      <PageHeader
        title="Attendance"
        description={waiting ? `${waiting} ${waiting === 1 ? "class is" : "classes are"} waiting for attendance this month.` : "Pick a day to take attendance for your classes."}
        breadcrumbs={[{ label: "Attendance" }]}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
        <AttendanceCalendar month={month} classes={classes} selected={date} today={today} />
        <DayClasses date={date} classes={date ? (byDate.get(date) ?? []) : []} />
      </div>
    </>
  );
}
