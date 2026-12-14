import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { formatDay, ChangeActionBadge, HealthBadge, Meter, TypeTag, percent } from "./ops-ui";
import { timeRange, type ChangeView, type SubjectProgress } from "@/modules/academic-operations/shared";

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
          <TableHead>Pace</TableHead>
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

export function ChangesTable({ changes }: { changes: ChangeView[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>When</TableHead>
          <TableHead>Change</TableHead>
          <TableHead>Lecture</TableHead>
          <TableHead>Details</TableHead>
          <TableHead>Reason</TableHead>
          <TableHead>By</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {changes.map((c) => (
          <TableRow key={c.id}>
            <TableCell className="whitespace-nowrap text-xs">{formatDateTime(c.createdAt)}</TableCell>
            <TableCell><ChangeActionBadge action={c.action} /></TableCell>
            <TableCell className="max-w-48 truncate">
              <span className="font-mono text-xs">{c.subjectCode}</span> <TypeTag type={c.type} /> {c.sectionName}
            </TableCell>
            <TableCell className="max-w-72 text-xs">
              {c.fromDate && c.toDate && (
                <span>
                  {formatDay(c.fromDate)} {c.fromStart !== null && c.fromEnd !== null && timeRange(c.fromStart, c.fromEnd)} → {formatDay(c.toDate)} {c.toStart !== null && c.toEnd !== null && timeRange(c.toStart, c.toEnd)}
                </span>
              )}
              {!c.toDate && c.fromDate && <span>{formatDay(c.fromDate)}</span>}
              {c.fromStatus && c.toStatus && <span> {c.fromStatus.toLowerCase()} → {c.toStatus.toLowerCase()}</span>}
              {c.fromFacultyName && c.toFacultyName && <span> {c.fromFacultyName} → {c.toFacultyName}</span>}
            </TableCell>
            <TableCell className="max-w-64 truncate text-xs" title={c.reason ?? undefined}>{c.reason ?? "—"}</TableCell>
            <TableCell className="max-w-40 truncate text-xs">{c.actorLabel}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
