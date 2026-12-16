import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { StatusBadge } from "@/components/shared/status-badge";
import { HealthBadge, Meter, percent } from "./ops-ui";
import type { HistoryEntry, SubjectProgress } from "@/modules/academic-operations/shared";

export function SubjectProgressTable({ subjects, linkPlans }: { subjects: SubjectProgress[]; linkPlans?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Subject</TableHead>
          <TableHead>Section</TableHead>
          <TableHead>Faculty</TableHead>
          <TableHead className="text-right">Theory</TableHead>
          <TableHead className="text-right">Practical</TableHead>
          <TableHead className="w-48">Completed vs expected</TableHead>
          <TableHead title="Schedule pace: completed lectures against the lectures due by the schedule">Schedule pace</TableHead>
          <TableHead className="text-right">Attendance risk</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {subjects.map((s) => {
          const { theory, practical, total } = s.progress;
          return (
            <TableRow key={s.planId}>
              <TableCell className="max-w-56 truncate">
                {linkPlans ? (
                  <Link href={`/academic-operations/plans/${s.planId}`} className="hover:underline">
                    <span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}
                  </Link>
                ) : (
                  <>
                    <span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}
                  </>
                )}
              </TableCell>
              <TableCell className="whitespace-nowrap">Section {s.sectionName} · {s.programLabel}</TableCell>
              <TableCell className="max-w-40 truncate">{s.facultyName}</TableCell>
              <TableCell className="text-right tabular-nums">{theory.completed}/{theory.required}</TableCell>
              <TableCell className="text-right tabular-nums">{practical.completed}/{practical.required}</TableCell>
              <TableCell>
                <div className="space-y-1">
                  <Meter
                    total={total.required}
                    label={`${total.completed} of ${total.required} completed`}
                    segments={[{ value: total.completed, className: "bg-success" }, { value: Math.max(0, total.scheduled - total.completed), className: "bg-informational/50" }]}
                  />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {percent(s.completionPercent)} done · {percent(s.expectedPercent)} expected
                  </p>
                </div>
              </TableCell>
              <TableCell><HealthBadge status={s.health.status} /></TableCell>
              <TableCell className="text-right tabular-nums">
                {s.attendance && s.attendance.evaluated > 0 ? `${s.attendance.below} below · ${s.attendance.approaching} near` : "—"}
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

const TONE: Record<HistoryEntry["tone"], "success" | "error" | "info" | "neutral"> = { success: "success", error: "error", info: "info", neutral: "neutral" };

/** Change History rows: lecture changes and schedule-level events share one shape. */
export function ChangesTable({ changes }: { changes: HistoryEntry[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Action</TableHead>
          <TableHead>Entity</TableHead>
          <TableHead>Before</TableHead>
          <TableHead>After</TableHead>
          <TableHead>Reason</TableHead>
          <TableHead>By</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {changes.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="whitespace-nowrap text-xs">{formatDateTime(c.at)}</TableCell>
            <TableCell><StatusBadge status={TONE[c.tone]}>{c.actionLabel}</StatusBadge></TableCell>
            <TableCell className="max-w-56 truncate text-xs" title={c.entity}>{c.entity}</TableCell>
            <TableCell className="max-w-56 truncate text-xs" title={c.before ?? undefined}>{c.before ?? "—"}</TableCell>
            <TableCell className="max-w-72 truncate text-xs" title={c.after ?? undefined}>{c.after ?? "—"}</TableCell>
            <TableCell className="max-w-64 truncate text-xs" title={c.reason ?? undefined}>{c.reason ?? "—"}</TableCell>
            <TableCell className="max-w-40 truncate text-xs">{c.actorLabel}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
