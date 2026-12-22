import { History } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDay } from "@/components/attendance/attendance-ui";
import type { HistoryRow } from "@/modules/attendance/shared";

/** One row per class: date, subject, section, how many students and whether it was submitted. No per-student detail. */
export function HistoryTable({ rows }: { rows: HistoryRow[] }) {
  if (!rows.length) return <EmptyState icon={History} title="No attendance recorded yet" description="Classes appear here after you save or submit their attendance." />;
  const th = "px-3 py-2 text-left text-xs font-medium text-muted-foreground";
  return (
    <div className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full text-sm">
        <caption className="sr-only">Attendance history</caption>
        <thead className="border-b"><tr><th scope="col" className={th}>Date</th><th scope="col" className={th}>Subject</th><th scope="col" className={th}>Section</th><th scope="col" className={`${th} text-right`}>Students</th><th scope="col" className={th}>Status</th></tr></thead>
        <tbody className="divide-y">
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="px-3 py-2.5 whitespace-nowrap">{formatDay(r.date)}</td>
              <td className="px-3 py-2.5"><span className="mr-2 font-mono text-xs text-muted-foreground">{r.subjectCode}</span>{r.subjectName}</td>
              <td className="px-3 py-2.5 whitespace-nowrap">{r.sectionName} · {r.admissionYear}</td>
              <td className="px-3 py-2.5 text-right tabular-nums">{r.status === "SUBMITTED" ? `${r.present} of ${r.total} present` : "—"}</td>
              <td className="px-3 py-2.5">{r.status === "SUBMITTED" ? <StatusBadge status="success">Submitted</StatusBadge> : <StatusBadge status="pending">Draft</StatusBadge>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HistoryPager({ page, pageSize, total, base }: { page: number; pageSize: number; total: number; base: string }) {
  const pages = Math.ceil(total / pageSize);
  if (pages <= 1) return null;
  const href = (p: number) => `/attendance/history?${base}${base ? "&" : ""}page=${p}`;
  const cls = "inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <nav aria-label="History pages" className="flex items-center justify-end gap-2 text-sm">
      <span className="text-muted-foreground tabular-nums">Page {page} of {pages}</span>
      {page > 1 && <Link href={href(page - 1)} className={cls}>Previous</Link>}
      {page < pages && <Link href={href(page + 1)} className={cls}>Next</Link>}
    </nav>
  );
}
