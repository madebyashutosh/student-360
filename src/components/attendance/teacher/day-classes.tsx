import { CalendarOff, Clock, Users } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge, type Status } from "@/components/shared/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { CLASS_STATE_LABELS, formatClock, type ClassAttendanceState, type TeacherClass } from "@/modules/attendance/shared";

const BADGE: Record<ClassAttendanceState, Status> = { DONE: "success", DRAFT: "pending", PENDING: "pending", MISSED: "error", UPCOMING: "neutral" };

export const formatLongDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export function ClassCard({ c }: { c: TeacherClass }) {
  const needs = c.state === "PENDING" || c.state === "MISSED" || c.state === "DRAFT";
  return (
    <li className="flex flex-col gap-3 rounded-lg border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums"><Clock aria-hidden className="size-3.5" />{formatClock(c.startMinutes)} to {formatClock(c.endMinutes)}</p>
        <h3 className="truncate text-base font-semibold">{c.subjectName} <span className="font-mono text-xs font-normal text-muted-foreground">{c.subjectCode}</span></h3>
        <p className="text-sm text-muted-foreground">Section {c.sectionName} · Batch {c.admissionYear}</p>
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><Users aria-hidden className="size-3.5" />{c.students === null ? "Student list not available" : `${c.students} students`}{c.state === "DONE" && c.present !== null && ` · ${c.present} present, ${c.absent} absent`}</p>
      </div>
      <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
        <StatusBadge status={BADGE[c.state]}>{CLASS_STATE_LABELS[c.state]}</StatusBadge>
        {c.state === "UPCOMING" ? (
          <span className="text-xs text-muted-foreground">Opens on the day of the class</span>
        ) : (
          <Link href={`/attendance/take/${c.lectureId}`} prefetch={false} className={cn(buttonVariants({ variant: needs ? "default" : "outline", size: "lg" }), "h-11 min-w-40")}>
            {c.state === "DONE" ? "View attendance" : c.state === "DRAFT" ? "Continue attendance" : "Take attendance"}
          </Link>
        )}
      </div>
    </li>
  );
}

/** The selected day's classes. An empty day says so and points nowhere: classes come from the timetable. */
export function DayClasses({ date, classes }: { date: string | null; classes: TeacherClass[] }) {
  if (!date) {
    return <EmptyState icon={CalendarOff} title="No classes this month" description="Your classes appear here once they are on the timetable. Nothing needs to be created for attendance." />;
  }
  return (
    <section aria-labelledby="day-heading" className="space-y-3">
      <h2 id="day-heading" className="text-base font-semibold">{formatLongDay(date)}</h2>
      {classes.length === 0 ? (
        <EmptyState icon={CalendarOff} title="No classes on this day" description="Pick a day with a dot on the calendar to see its classes." />
      ) : (
        <ul className="space-y-3">{classes.map((c) => <ClassCard key={c.lectureId} c={c} />)}</ul>
      )}
    </section>
  );
}
