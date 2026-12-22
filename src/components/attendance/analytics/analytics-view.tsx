import { BarChart3 } from "lucide-react";
import Link from "next/link";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { AnalyticsStudent, AttendanceAnalytics, GroupRow } from "@/modules/attendance";
import { DistributionChart, TrendChart } from "./analytics-charts";

const pct = (v: number | null) => (v === null ? "—" : `${v}%`);
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

function Panel({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border bg-card">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b px-4 py-2.5">
        <h2 className="text-sm font-semibold">{title}</h2>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </header>
      {children}
    </section>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="px-4 py-6 text-sm text-muted-foreground">{text}</p>;
}

function GroupTable({ rows, first }: { rows: GroupRow[]; first: string }) {
  if (!rows.length) return <Empty text="No attendance submitted for this selection." />;
  return (
    <Table>
      <TableHeader><TableRow><TableHead>{first}</TableHead><TableHead className="text-right">Classes</TableHead><TableHead className="text-right">Students</TableHead><TableHead className="text-right">Attendance</TableHead><TableHead className="text-right">Below minimum</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={r.key}>
            <TableCell className="max-w-72 truncate font-medium">{r.label}</TableCell>
            <TableCell className="text-right tabular-nums">{r.sessions}</TableCell>
            <TableCell className="text-right tabular-nums">{r.students}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{pct(r.percent)}</TableCell>
            <TableCell className="text-right tabular-nums">{r.below || "—"}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function StudentTable({ rows, showStatus }: { rows: AnalyticsStudent[]; showStatus?: string }) {
  return (
    <Table>
      <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Section</TableHead><TableHead className="text-right">Attended</TableHead><TableHead className="text-right">Attendance</TableHead>{showStatus && <TableHead className="text-right">{showStatus}</TableHead>}<TableHead className="text-right">Minimum</TableHead></TableRow></TableHeader>
      <TableBody>
        {rows.map((s) => (
          <TableRow key={s.studentId}>
            <TableCell className="max-w-64"><p className="truncate font-medium">{s.name}</p><p className="font-mono text-xs text-muted-foreground">{s.institutionalId ?? "No student ID"}</p></TableCell>
            <TableCell className="text-muted-foreground">{s.section} · {s.batch}</TableCell>
            <TableCell className="text-right tabular-nums">{s.attended} / {s.marked}</TableCell>
            <TableCell className="text-right font-semibold tabular-nums">{pct(s.percent)}</TableCell>
            {showStatus && <TableCell className="text-right tabular-nums">{s.byStatus[showStatus.toUpperCase() as keyof typeof s.byStatus] ?? 0}</TableCell>}
            <TableCell className="text-right tabular-nums text-muted-foreground">{s.threshold === null ? "—" : `${s.threshold}%`}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Read-only dashboard over one `AttendanceAnalytics` result. Everything shown was already scoped on the server. */
export function AnalyticsView({ data, statusLabel }: { data: AttendanceAnalytics; statusLabel: string | null }) {
  const { overall, threshold } = data;
  const empty = overall.sessions === 0;
  return (
    <div className="space-y-4">
      {data.truncated && <Alert variant="warning"><AlertTitle>Showing the most recent classes</AlertTitle><AlertDescription>This selection is very large. Narrow the date range or choose a section to see everything.</AlertDescription></Alert>}

      <div className="flex flex-wrap items-end gap-x-8 gap-y-2 rounded-lg border bg-card px-4 py-3" aria-label="Summary">
        <div><p className="text-xs text-muted-foreground">Overall attendance</p><p className="text-3xl font-bold tabular-nums">{pct(overall.percent)}</p></div>
        <p className="pb-1 text-sm text-muted-foreground tabular-nums">{overall.sessions} classes · {overall.students} students · {overall.attended} of {overall.marked} marks present</p>
        <p className="ml-auto pb-1 text-sm text-muted-foreground">{threshold.value === null ? "No minimum set" : `Minimum ${threshold.value}%${threshold.source === "custom" ? " (custom)" : ""}`} · {data.lowTotal} below</p>
      </div>
      {data.excludedSessions > 0 && <p className="text-xs text-muted-foreground">{data.excludedSessions} submitted {data.excludedSessions === 1 ? "session was" : "sessions were"} left out because the class was cancelled or not held.</p>}

      {empty ? (
        <EmptyState icon={BarChart3} title="No attendance in this period" description="Nothing has been submitted for the selected dates and filters. Widen the date range, or check the missing submissions below." />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border bg-card"><TrendChart weekly={data.weekly} monthly={data.monthly} /></div>
            <div className="rounded-lg border bg-card"><DistributionChart buckets={data.distribution} /></div>
          </div>

          <Panel title="Students below the minimum" note={data.lowTotal > data.lowStudents.length ? `Lowest ${data.lowStudents.length} of ${data.lowTotal}` : undefined}>
            {threshold.value === null ? <Empty text="No institutional minimum applies here. Enter a percentage above to flag students." /> : data.lowStudents.length === 0 ? <Empty text={`Every student is at or above ${threshold.value}%.`} /> : <StudentTable rows={data.lowStudents} />}
          </Panel>

          {statusLabel && (
            <Panel title={`Students with at least one “${statusLabel}” mark`}>
              {data.studentsListed.length ? <StudentTable rows={data.studentsListed} showStatus={statusLabel} /> : <Empty text="No student matches that status." />}
            </Panel>
          )}

          <Panel title="Subject comparison"><GroupTable rows={data.subjects} first="Subject" /></Panel>
          <Panel title="By section"><GroupTable rows={data.sections} first="Section" /></Panel>
          {data.scope !== "TEACHER" && <Panel title="By batch"><GroupTable rows={data.batches} first="Batch" /></Panel>}

          {data.sessions.length > 0 && (
            <Panel title="Class-by-class history" note={data.sessionsTotal > data.sessions.length ? `Latest ${data.sessions.length} of ${data.sessionsTotal}` : undefined}>
              <Table>
                <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Subject</TableHead><TableHead>Section</TableHead><TableHead className="text-right">Present</TableHead><TableHead className="text-right">Absent</TableHead><TableHead className="text-right">Attendance</TableHead></TableRow></TableHeader>
                <TableBody>
                  {data.sessions.map((s) => (
                    <TableRow key={s.id}>
                      <TableCell className="whitespace-nowrap">{day(s.date)}</TableCell>
                      <TableCell className="max-w-64 truncate">{s.subjectCode} · {s.subjectName}</TableCell>
                      <TableCell>{s.sectionName}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.attended}</TableCell>
                      <TableCell className="text-right tabular-nums">{s.absent}</TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{pct(s.percent)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Panel>
          )}
        </>
      )}

      {data.scope !== "MENTOR" && (
        <Panel title="Classes with no attendance submitted" note="Not absences: no one has been marked for these classes">
          {data.missing.length === 0 ? (
            <Empty text="Every held class in this period has its attendance submitted." />
          ) : (
            <Table>
              <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Subject</TableHead><TableHead>Section</TableHead>{data.scope !== "TEACHER" && <TableHead>Teacher</TableHead>}<TableHead>Status</TableHead>{data.scope === "TEACHER" && <TableHead className="w-24"><span className="sr-only">Open</span></TableHead>}</TableRow></TableHeader>
              <TableBody>
                {data.missing.map((m) => (
                  <TableRow key={m.lectureId}>
                    <TableCell className="whitespace-nowrap">{day(m.date)}</TableCell>
                    <TableCell className="max-w-64 truncate">{m.subjectCode} · {m.subjectName}</TableCell>
                    <TableCell>{m.sectionName}</TableCell>
                    {data.scope !== "TEACHER" && <TableCell className="text-muted-foreground">{m.teacher ?? "—"}</TableCell>}
                    <TableCell>{m.state === "DRAFT" ? <StatusBadge status="pending">Saved, not submitted</StatusBadge> : <StatusBadge status="warning">Not taken</StatusBadge>}</TableCell>
                    {data.scope === "TEACHER" && <TableCell><Link href={`/attendance/take/${m.lectureId}`} className="text-sm font-medium text-informational hover:underline">Take now</Link></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Panel>
      )}
    </div>
  );
}
