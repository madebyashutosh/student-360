import { BookOpenCheck, CalendarCheck, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import type { Actor } from "@/lib/permissions/types";
import { cn, formatDate } from "@/lib/utils";
import { listSubjects } from "@/modules/academics";
import type { StudentAcademicRecord } from "@/modules/academics/shared";
import { ELIGIBILITY_LABELS } from "@/modules/attendance/shared";
import { loadAcademic, loadAttendance } from "./loaders";
import { AcademicSummary, AttendanceBrief, SgpaChart } from "./report-card";
import { Quiet, Section } from "./section";
import { DraftResults, SubjectAllocation } from "./staff-tools";
import { toTranscript } from "./transcript-data";
import { Transcript } from "./transcript";

function Disclosure({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <details className="group border-b">
      <summary className="flex cursor-pointer list-none items-baseline gap-3 rounded-md py-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <span className="text-sm font-semibold">{title}</span>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        <ChevronDown className="ml-auto size-4 self-center text-muted-foreground transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden />
      </summary>
      <div className="pb-4">{children}</div>
    </details>
  );
}

function Backlogs({ record }: { record: StudentAcademicRecord }) {
  const th = "px-2 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <caption className="sr-only">Subjects not passed at first attempt</caption>
        <thead><tr className="border-y text-left"><th scope="col" className={th}>Subject</th><th scope="col" className={cn(th, "text-right")}>Semester</th><th scope="col" className={cn(th, "text-right")}>Attempts</th><th scope="col" className={th}>Status</th></tr></thead>
        <tbody>
          {record.backlogs.map((b) => (
            <tr key={b.subjectId} className="border-b last:border-b-0">
              <th scope="row" className="px-2 py-2 text-left font-normal"><span className="mr-2 font-mono text-xs text-muted-foreground">{b.subjectCode}</span>{b.subjectName}</th>
              <td className="px-2 py-2 text-right tabular-nums">{b.originalSemester}</td>
              <td className="px-2 py-2 text-right tabular-nums">{b.attempts.length}</td>
              <td className={cn("px-2 py-2", b.status === "ACTIVE" ? "font-medium text-warning" : "text-muted-foreground")}>{b.status === "ACTIVE" ? "Not yet cleared" : `Cleared${b.cleared ? `, semester ${b.cleared.semester} (${b.cleared.academicYear})` : ""}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function History({ record }: { record: StudentAcademicRecord }) {
  const th = "px-2 py-2 text-[11px] font-medium tracking-wide text-muted-foreground uppercase";
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Programme, section and semester history</caption>
          <thead><tr className="border-y text-left"><th scope="col" className={th}>Department</th><th scope="col" className={th}>Programme</th><th scope="col" className={th}>Section</th><th scope="col" className={cn(th, "text-right")}>Semester</th><th scope="col" className={th}>From</th><th scope="col" className={th}>To</th></tr></thead>
          <tbody>
            {record.mappings.map((m) => (
              <tr key={m.id} className="border-b last:border-b-0">
                <td className="px-2 py-2">{m.department ?? "—"}</td><td className="px-2 py-2">{m.program ?? "—"}</td><td className="px-2 py-2">{m.section ?? "—"}</td>
                <td className="px-2 py-2 text-right tabular-nums">{m.semester ?? "—"}</td><td className="px-2 py-2">{formatDate(m.from)}</td><td className="px-2 py-2 text-muted-foreground">{m.to ? formatDate(m.to) : "Current"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Every move between programme, section or semester is kept as a new row; earlier mappings are never overwritten.</p>
    </>
  );
}

/**
 * The Academics tab as an official record: summary, semester transcript with expandable subject results, then
 * only what applies (backlogs, staff tools, history) and a short attendance note. One load of each record.
 */
export async function AcademicReport({ actor, id, semester, modules }: { actor: Actor; id: string; semester: string | undefined; modules: ReadonlySet<string> }) {
  const [academic, attendance] = await Promise.all([modules.has("academics") ? loadAcademic(actor, id) : null, modules.has("attendance") ? loadAttendance(actor, id) : null]);
  const subjects = academic?.canManage ? await listSubjects(actor).catch(() => []) : [];
  const transcript = academic ? toTranscript(academic) : [];
  const wanted = Number(semester);
  const open = transcript.find((s) => s.semester === wanted)?.semester ?? transcript[0]?.semester ?? null;
  const latestAttendance = attendance?.semesters.filter((s) => s.conducted > 0).sort((a, b) => b.semester - a.semester)[0];

  return (
    <div className="space-y-8">
      {modules.has("academics") && (
        <Section id="report-card" icon={BookOpenCheck} title="Academic record" note="Published results only">
          {!academic ? (
            <Quiet>Academic records are not available to you.</Quiet>
          ) : transcript.length === 0 ? (
            <EmptyState icon={BookOpenCheck} title="No results have been published yet" description="Semester results appear here once an examination is published." />
          ) : (
            <div className="space-y-6">
              <AcademicSummary record={academic} id={id} />
              <div className="grid gap-x-10 gap-y-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
                <Transcript semesters={transcript} initiallyOpen={open} />
                <SgpaChart record={academic} />
              </div>
              <div className="border-t">
                {academic.backlogs.length > 0 && <Disclosure title="Backlogs" hint={`${academic.overview.activeBacklogs} active, ${academic.backlogs.length} in total`}><Backlogs record={academic} /></Disclosure>}
                {academic.canManage && academic.drafts.length > 0 && <Disclosure title="Unpublished results" hint="Visible to staff only"><DraftResults blocks={academic.drafts} /></Disclosure>}
                {(academic.canManage || academic.allocations.length > 0) && <Disclosure title="Subject allocation" hint={`${academic.allocations.length} allocated`}><SubjectAllocation record={academic} subjects={subjects} /></Disclosure>}
                {academic.mappings.length > 0 && <Disclosure title="Programme and section history"><History record={academic} /></Disclosure>}
              </div>
            </div>
          )}
        </Section>
      )}
      {modules.has("attendance") && (
        <Section id="attendance-summary" icon={CalendarCheck} title="Attendance" note={latestAttendance ? `Semester ${latestAttendance.semester}: ${ELIGIBILITY_LABELS[latestAttendance.status].toLowerCase()}` : "Summary"}>
          {attendance ? <AttendanceBrief record={attendance} href={`/attendance/students/${id}`} /> : <Quiet>Attendance is not available to you.</Quiet>}
        </Section>
      )}
    </div>
  );
}
