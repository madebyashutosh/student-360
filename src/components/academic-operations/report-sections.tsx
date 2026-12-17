import Link from "next/link";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ExtraBreakdownRow, ExtraClassReport } from "@/modules/academic-operations/reporting";
import { ATTENTION_LABELS, type AttentionItem, type AttentionKind } from "@/modules/academic-operations/shared";
import { ExtraTag, LectureStatusBadge, Section, TypeTag, formatDay } from "./ops-ui";
import { Pager } from "@/components/shared/pager";

function BreakdownTable({ title, rows }: { title: string; rows: ExtraBreakdownRow[] }) {
  return (
    <div className="min-w-0 rounded-lg border">
      <h3 className="border-b px-3 py-2 text-sm font-semibold">{title}</h3>
      <div className="max-h-72 overflow-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{title.replace("By ", "").replace(/^./, (c) => c.toUpperCase())}</TableHead>
              <TableHead className="text-right">Scheduled</TableHead>
              <TableHead className="text-right">Completed</TableHead>
              <TableHead className="text-right">Cancelled</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="max-w-56 truncate" title={r.label}>{r.label}</TableCell>
                <TableCell className="text-right tabular-nums">{r.scheduled}</TableCell>
                <TableCell className="text-right tabular-nums">{r.completed}</TableCell>
                <TableCell className="text-right tabular-nums">{r.cancelled + r.notConducted}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Extra classes on their own: never added to required completion and never reducing the pending required lectures. */
export function ExtraClassSection({ report, pathname, params }: { report: ExtraClassReport; pathname: string; params: Record<string, string | undefined> }) {
  const { totals, reasons } = report;
  return (
    <Section title="Extra classes">
      <div className="space-y-4 p-4">
        <p className="text-sm text-muted-foreground">
          <span className="font-semibold tabular-nums text-foreground">{totals.scheduled}</span> scheduled · <span className="font-semibold tabular-nums text-foreground">{totals.completed}</span> completed · {totals.upcoming} upcoming · {totals.cancelled} cancelled · {totals.notConducted} not conducted. They are held outside the lecture plan, so they never count towards required completion or reduce pending required lectures; subtopics recorded in them still count towards Syllabus pace.
        </p>
        {reasons.total === 0 ? (
          <p className="text-sm text-muted-foreground">No extra classes in this selection.</p>
        ) : (
          <>
            <div className="grid gap-3 lg:grid-cols-3">
              <BreakdownTable title="By subject" rows={report.bySubject} />
              <BreakdownTable title="By section" rows={report.bySection} />
              <BreakdownTable title="By faculty" rows={report.byFaculty} />
            </div>
            <div className="rounded-lg border">
              <h3 className="border-b px-3 py-2 text-sm font-semibold">Extra classes and the reason each was held</h3>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>Date</TableHead><TableHead>Subject</TableHead><TableHead>Section</TableHead><TableHead>Faculty</TableHead><TableHead>Status</TableHead><TableHead>Reason</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {reasons.rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="whitespace-nowrap text-xs">{formatDay(r.date)}</TableCell>
                        <TableCell className="whitespace-nowrap"><span className="font-mono text-xs">{r.subjectCode}</span> <TypeTag type={r.type} /> <ExtraTag /></TableCell>
                        <TableCell className="whitespace-nowrap">Section {r.sectionName} · {r.programLabel}</TableCell>
                        <TableCell className="max-w-40 truncate">{r.facultyName}</TableCell>
                        <TableCell><LectureStatusBadge status={r.status} /></TableCell>
                        <TableCell className="max-w-96 whitespace-normal text-xs">{r.reason ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              <Pager page={reasons.page} pageCount={Math.ceil(reasons.total / reasons.pageSize)} total={reasons.total} pathname={pathname} params={{ ...params, xpage: undefined }} pageParam="xpage" />
            </div>
          </>
        )}
      </div>
    </Section>
  );
}

const KIND_ORDER: AttentionKind[] = ["CAPACITY", "INCOMPLETE_TIMETABLE", "SCHEDULE_PACE", "ATTENDANCE", "UNMARKED", "NO_PLAN"];

/** What needs attention: each health indicator with how many sections or subjects it affects, and the first few. */
export function AttentionPanel({ items, progressHref, perKind = 4 }: { items: AttentionItem[]; progressHref: string; perKind?: number }) {
  if (items.length === 0) return <p className="px-4 py-6 text-center text-sm text-muted-foreground">Nothing needs attention in this selection.</p>;
  return (
    <div className="grid gap-4 p-4 md:grid-cols-2 xl:grid-cols-3">
      {KIND_ORDER.map((kind) => {
        const list = items.filter((i) => i.kind === kind);
        if (!list.length) return null;
        return (
          <div key={kind} className="min-w-0 space-y-1.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              {ATTENTION_LABELS[kind]}
              <StatusBadge status={list.some((i) => i.severity === "CRITICAL") ? "error" : "warning"}>{list.length}</StatusBadge>
            </h3>
            <ul className="space-y-1 text-sm">
              {list.slice(0, perKind).map((i, n) => (
                <li key={n} className="truncate" title={i.message}>
                  <Link href={`${progressHref}${progressHref.includes("?") ? "&" : "?"}section=${i.sectionId}`} className="hover:underline">
                    Section {i.sectionName}{i.subjectCode ? ` · ${i.subjectCode}` : ""}
                  </Link>
                  <span className="text-muted-foreground"> · {i.message}</span>
                </li>
              ))}
            </ul>
            {list.length > perKind && <p className="text-xs text-muted-foreground">and {list.length - perKind} more in Progress</p>}
          </div>
        );
      })}
    </div>
  );
}
