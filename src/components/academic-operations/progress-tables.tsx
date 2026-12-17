import Link from "next/link";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDateTime } from "@/lib/utils";
import { StatusBadge } from "@/components/shared/status-badge";
import { HealthBadge, Meter, TimetableStateBadge, percent } from "./ops-ui";
import { HelpLabel, SCHEDULE_PACE_HELP } from "./help-label";
import type { ProgressSummary } from "@/modules/academic-operations/calc";
import type { FacultyProgress, HistoryEntry, SectionProgress, SubjectProgress } from "@/modules/academic-operations/shared";

const RISK_TEXT = (s: { attendance: SubjectProgress["attendance"]; capacityShortfall: number; progress: SubjectProgress["progress"] }) => {
  const parts: string[] = [];
  if (s.capacityShortfall > 0) parts.push(`${s.capacityShortfall} may not fit`);
  if (s.progress.total.unscheduled > 0 && s.capacityShortfall === 0) parts.push(`${s.progress.total.unscheduled} unscheduled`);
  if (s.attendance && s.attendance.evaluated > 0 && s.attendance.below > 0) parts.push(`${s.attendance.below} below attendance`);
  if (s.progress.overdueUnmarked > 0) parts.push(`${s.progress.overdueUnmarked} unmarked`);
  return parts;
};

function Completion({ t, completion, expected }: { t: ProgressSummary["total"]; completion: number | null; expected: number | null }) {
  return (
    <div className="space-y-1">
      <Meter total={t.required} label={`${t.completed} of ${t.required} completed`} segments={[{ value: t.completed, className: "bg-success" }, { value: Math.max(0, t.scheduled - t.completed), className: "bg-informational/50" }]} />
      <p className="text-xs text-muted-foreground tabular-nums">{percent(completion)} done · {percent(expected)} expected</p>
    </div>
  );
}

const PACE_HEAD = <TableHead><HelpLabel label="Schedule pace" help={SCHEDULE_PACE_HELP} /></TableHead>;

/** Subject-wise (one row per lecture plan). Required and extra counts are separate columns. */
export function SubjectProgressTable({ subjects, linkPlans, syllabusLinks }: { subjects: SubjectProgress[]; linkPlans?: boolean; syllabusLinks?: boolean }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Subject</TableHead>
          <TableHead>Section</TableHead>
          <TableHead>Faculty</TableHead>
          <TableHead className="text-right">Required scheduled</TableHead>
          <TableHead className="text-right">Required completed</TableHead>
          <TableHead className="text-right">Pending</TableHead>
          <TableHead className="text-right">Extra sched. / done</TableHead>
          <TableHead className="w-44">Completed vs expected</TableHead>
          {PACE_HEAD}
          <TableHead>Risks</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {subjects.map((s) => {
          const t = s.progress.total;
          const risks = RISK_TEXT(s);
          return (
            <TableRow key={s.planId}>
              <TableCell className="max-w-56 truncate">
                {linkPlans ? (
                  <Link href={`/academic-operations/plans/${s.planId}`} className="hover:underline"><span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}</Link>
                ) : (
                  <><span className="font-mono text-xs">{s.subjectCode}</span> {s.subjectName}</>
                )}
                {syllabusLinks && <Link href={`/academic-operations/teaching?plan=${s.planId}`} className="ml-2 text-xs text-informational hover:underline">Syllabus</Link>}
              </TableCell>
              <TableCell className="whitespace-nowrap">Section {s.sectionName} · {s.programLabel}</TableCell>
              <TableCell className="max-w-40 truncate">{s.facultyName}</TableCell>
              <TableCell className="text-right tabular-nums">{t.scheduled}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.completed}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.pending}</TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">{t.extraScheduled} / {t.extraCompleted}</TableCell>
              <TableCell><Completion t={t} completion={s.completionPercent} expected={s.expectedPercent} /></TableCell>
              <TableCell><HealthBadge status={s.health.status} /></TableCell>
              <TableCell className="max-w-56 whitespace-normal text-xs text-muted-foreground">{risks.length ? risks.join(" · ") : "—"}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}

/** Section-wise: one row per section and semester; the section name drills down to its subjects. */
export function SectionProgressTable({ sections, hrefFor }: { sections: SectionProgress[]; hrefFor: (s: SectionProgress) => string }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Section</TableHead>
          <TableHead className="text-right">Subjects</TableHead>
          <TableHead className="text-right">Required scheduled</TableHead>
          <TableHead className="text-right">Required completed</TableHead>
          <TableHead className="text-right">Pending</TableHead>
          <TableHead className="text-right">Extra sched. / done</TableHead>
          <TableHead className="w-44">Completed vs expected</TableHead>
          {PACE_HEAD}
          <TableHead>Timetable</TableHead>
          <TableHead>Risks</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {sections.map((s) => {
          const t = s.progress.total;
          const risks = [s.capacityShortfall > 0 ? `${s.capacityShortfall} may not fit` : null, s.attendanceBelow > 0 ? `${s.attendanceBelow} below attendance` : null, s.progress.overdueUnmarked > 0 ? `${s.progress.overdueUnmarked} unmarked` : null, s.subjectHealth.critical + s.subjectHealth.attention > 0 ? `${s.subjectHealth.critical + s.subjectHealth.attention} subject(s) flagged` : null].filter(Boolean);
          return (
            <TableRow key={`${s.sectionId}|${s.academicYear}|${s.semester}`}>
              <TableCell className="whitespace-nowrap">
                <Link href={hrefFor(s)} className="font-medium hover:underline">Section {s.sectionName} · {s.programLabel}</Link>
                <p className="text-xs text-muted-foreground">{s.academicYear} · Semester {s.semester}</p>
              </TableCell>
              <TableCell className="text-right tabular-nums">{s.plans}</TableCell>
              <TableCell className="text-right tabular-nums">{t.scheduled}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.completed}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.pending}</TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">{t.extraScheduled} / {t.extraCompleted}</TableCell>
              <TableCell><Completion t={t} completion={s.completionPercent} expected={s.expectedPercent} /></TableCell>
              <TableCell><HealthBadge status={s.health.status} /></TableCell>
              <TableCell><TimetableStateBadge state={s.timetable} /></TableCell>
              <TableCell className="max-w-56 whitespace-normal text-xs text-muted-foreground">{risks.length ? risks.join(" · ") : "—"}</TableCell>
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

/** Faculty-wise: one row per faculty member for the whole selection. */
export function FacultyProgressTable({ faculty }: { faculty: FacultyProgress[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Faculty</TableHead>
          <TableHead className="text-right">Plans / sections</TableHead>
          <TableHead className="text-right">Required scheduled</TableHead>
          <TableHead className="text-right">Required completed</TableHead>
          <TableHead className="text-right">Pending</TableHead>
          <TableHead className="text-right">Extra sched. / done</TableHead>
          <TableHead className="w-44">Completed vs expected</TableHead>
          {PACE_HEAD}
        </TableRow>
      </TableHeader>
      <TableBody>
        {faculty.map((f) => {
          const t = f.progress.total;
          return (
            <TableRow key={f.facultyId}>
              <TableCell className="max-w-48 truncate">{f.facultyName}</TableCell>
              <TableCell className="text-right tabular-nums">{f.plans} / {f.sections}</TableCell>
              <TableCell className="text-right tabular-nums">{t.scheduled}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.completed}/{t.required}</TableCell>
              <TableCell className="text-right tabular-nums">{t.pending}</TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">{t.extraScheduled} / {t.extraCompleted}</TableCell>
              <TableCell><Completion t={t} completion={f.completionPercent} expected={f.expectedPercent} /></TableCell>
              <TableCell><HealthBadge status={f.health.status} /></TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
