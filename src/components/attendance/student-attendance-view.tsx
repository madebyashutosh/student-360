"use client";

import { CalendarOff } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { STATUS_LABELS, type StudentAttendanceRecord } from "@/modules/attendance/shared";
import { EligibilityBadge, REASON_TEXT, formatDay, formatPercent } from "./attendance-ui";

export function StudentAttendanceView({ record }: { record: StudentAttendanceRecord }) {
  const semesters = [...record.semesters].sort((a, b) => b.semester - a.semester);
  const [semester, setSemester] = useState<string>(String(semesters[0]?.semester ?? ""));
  const current = semesters.find((s) => String(s.semester) === semester);

  if (semesters.length === 0) {
    return (
      <EmptyState
        icon={CalendarOff}
        title="No attendance to show yet"
        description="Attendance appears once subjects are allocated to the student and sessions are submitted. If you expected something here, ask your department's academic office."
      />
    );
  }
  const history = record.history.filter((h) => String(h.semester) === semester);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Select value={semester} onValueChange={setSemester}>
          <SelectTrigger className="h-9 w-48" aria-label="Semester">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {semesters.map((s) => (
              <SelectItem key={s.semester} value={String(s.semester)}>Semester {s.semester}{s.academicYear ? ` · ${s.academicYear}` : ""}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <HelpHint to="attendanceStudent" />
      </div>

      {current && (
        <>
          <dl className="grid grid-cols-2 divide-x divide-y rounded-lg border bg-card sm:grid-cols-4 sm:divide-y-0">
            <div className="px-4 py-3">
              <dt className="text-xs text-muted-foreground">Semester attendance</dt>
              <dd className="text-2xl font-semibold tabular-nums">{formatPercent(current.percent)}</dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-xs text-muted-foreground">Attended / conducted</dt>
              <dd className="text-2xl font-semibold tabular-nums">{current.attended} / {current.conducted}</dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-xs text-muted-foreground">Required</dt>
              <dd className="text-2xl font-semibold tabular-nums">{current.threshold === null ? "—" : `${current.threshold}%`}</dd>
            </div>
            <div className="px-4 py-3">
              <dt className="text-xs text-muted-foreground">Eligibility</dt>
              <dd className="mt-1"><EligibilityBadge status={current.status} /></dd>
              {current.reason && <p className="mt-1 text-xs text-muted-foreground">{REASON_TEXT[current.reason]}</p>}
            </div>
          </dl>

          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Subject-wise attendance</h2>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead className="text-right">Attended</TableHead>
                  <TableHead className="text-right">Conducted</TableHead>
                  <TableHead className="text-right">Attendance</TableHead>
                  <TableHead className="text-right">Required</TableHead>
                  <TableHead>Eligibility</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {current.subjects.map((s) => (
                  <TableRow key={s.subjectId}>
                    <TableCell className="max-w-64 truncate"><span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.attended}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.conducted}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatPercent(s.percent)}</TableCell>
                    <TableCell className="text-right tabular-nums">{s.threshold === null ? "—" : `${s.threshold}%`}</TableCell>
                    <TableCell>
                      <EligibilityBadge status={s.status} />
                      {s.reason && <span className="ml-2 text-xs text-muted-foreground">{REASON_TEXT[s.reason]}</span>}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </section>

          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Attendance history</h2>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Date</TableHead><TableHead>Subject</TableHead><TableHead>Session</TableHead><TableHead>Status</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {history.map((h) => (
                  <TableRow key={h.sessionId}>
                    <TableCell>{formatDay(h.date)}</TableCell>
                    <TableCell className="max-w-64 truncate"><span className="font-mono text-xs">{h.subjectCode}</span> {h.subjectName}</TableCell>
                    <TableCell>{h.slot}</TableCell>
                    <TableCell>{STATUS_LABELS[h.status]}</TableCell>
                  </TableRow>
                ))}
                {history.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No submitted sessions for this semester.</TableCell></TableRow>}
              </TableBody>
            </Table>
          </section>
        </>
      )}

      {record.corrections.length > 0 && (
        <section className="rounded-lg border bg-card">
          <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Corrections to your attendance</h2>
          <Table>
            <TableHeader>
              <TableRow><TableHead>Session</TableHead><TableHead>Change</TableHead><TableHead>Reason</TableHead><TableHead>By</TableHead><TableHead>When</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {record.corrections.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>{c.subjectCode} · {formatDay(c.date)}</TableCell>
                  <TableCell>{c.fromStatus ? STATUS_LABELS[c.fromStatus] : "—"} → {STATUS_LABELS[c.toStatus]}</TableCell>
                  <TableCell className="max-w-64 truncate" title={c.reason}>{c.reason}</TableCell>
                  <TableCell>{c.correctedBy}</TableCell>
                  <TableCell>{formatDateTime(c.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
      <p className="text-xs text-muted-foreground">
        Attendance is calculated automatically from submitted sessions and cannot be edited here. If something looks wrong, ask the faculty member for the subject or your department office to review it.
      </p>
    </div>
  );
}
