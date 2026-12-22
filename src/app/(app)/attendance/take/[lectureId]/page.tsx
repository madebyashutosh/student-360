import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { ClassProgressPanel } from "@/components/attendance/teacher/class-progress-panel";
import { MarkSheet } from "@/components/attendance/teacher/mark-sheet";
import { formatLongDay } from "@/components/attendance/teacher/day-classes";
import { PageHeader } from "@/components/shared/page-header";
import { AppError } from "@/lib/errors/app-error";
import { getClassProgress } from "@/modules/academic-operations";
import { requireModulePage } from "@/modules/access";
import { formatClock, getLectureAttendance } from "@/modules/attendance";
import { z } from "zod";

export const metadata: Metadata = { title: "Take attendance · Student 360" };

export default async function TakeAttendancePage({ params }: { params: Promise<{ lectureId: string }> }) {
  const actor = await requireModulePage("attendance", "VIEW");
  const { lectureId } = await params;
  if (!z.string().uuid().safeParse(lectureId).success) notFound();
  const data = await getLectureAttendance(actor, lectureId).catch((err: unknown) => {
    if (err instanceof AppError && err.status === 404) notFound();
    if (err instanceof AppError && (err.status === 403 || err.status === 409)) redirect("/attendance");
    throw err;
  });
  // Progress is separate from attendance: a failure here must not hide the attendance sheet.
  const progress = await getClassProgress(actor, lectureId).catch(() => null);
  const c = data.lecture;
  return (
    <>
      <PageHeader
        title={`${c.subjectName} · Section ${c.sectionName}`}
        description={`${formatLongDay(c.date)}, ${formatClock(c.startMinutes)} to ${formatClock(c.endMinutes)} · Batch ${c.admissionYear} · ${data.roster.length} students`}
        breadcrumbs={[{ label: "Attendance", href: `/attendance?month=${c.date.slice(0, 7)}&date=${c.date}` }, { label: "Take attendance" }]}
      />
      <MarkSheet lectureId={lectureId} roster={data.roster} canMark={data.canMark} canEdit={data.canEdit} submitted={data.submitted} note={data.note} />
      {progress && <ClassProgressPanel key={`${progress.history.length}-${progress.recorded}`} lectureId={lectureId} view={progress} />}
    </>
  );
}
