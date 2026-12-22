import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HistoryPager, HistoryTable } from "@/components/attendance/teacher/history-table";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { getAttendanceHistory, isTeacherOnly } from "@/modules/attendance";
import { z } from "zod";

export const metadata: Metadata = { title: "Attendance history · Student 360" };

const query = z.object({ subject: z.string().uuid().optional().catch(undefined), section: z.string().uuid().optional().catch(undefined), page: z.coerce.number().int().min(1).catch(1) });

export default async function HistoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("attendance", "CREATE");
  if (!isTeacherOnly(actor)) redirect("/attendance");
  const q = query.parse(await searchParams);
  const history = await getAttendanceHistory(actor, { subjectId: q.subject, sectionId: q.section, page: q.page });
  const base = new URLSearchParams([...(q.subject ? [["subject", q.subject]] : []), ...(q.section ? [["section", q.section]] : [])]).toString();
  return (
    <>
      <PageHeader
        title="Attendance history"
        description={q.subject || q.section ? "Classes for the selected subject and section." : "Every class you have recorded, newest first."}
        breadcrumbs={[{ label: "Attendance", href: "/attendance" }, { label: "History" }]}
        actions={(q.subject || q.section) && <Link href="/attendance/history" className="text-sm font-medium text-informational hover:underline">Show all sections</Link>}
      />
      <HistoryTable rows={history.items} />
      <HistoryPager page={history.page} pageSize={history.pageSize} total={history.total} base={base} />
    </>
  );
}
