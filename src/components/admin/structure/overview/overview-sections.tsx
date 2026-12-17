import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { cn, formatDateTime } from "@/lib/utils";
import { AUDIT_ACTION_LABELS, type AuditAction, type AuditEntryView } from "@/modules/audit/shared";
import type { DepartmentDistributionRow, HealthItem, StructureOverview } from "@/modules/institution";
import { GrowOnView } from "./motion";

const LIST_LIMIT = 8;
const LINK = "text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

export interface OverviewCan {
  /** Create rows in the institutional structure. */
  create: boolean;
  /** Create semester calendars (and so academic years). */
  calendarCreate: boolean;
  calendarView: boolean;
}

/** Flat section: a heading row over its content. Callers group sections inside one bordered container. */
function Section({ id, title, aside, children }: { id: string; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <div className="flex items-center justify-between gap-2 border-b px-4 py-2.5">
        <h2 id={id} className="text-sm font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Panel containing several sections separated by dividers. */
export function Panel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("rounded-lg border bg-card", className)}>{children}</div>;
}

const Empty = ({ children }: { children: React.ReactNode }) => <p className="px-4 py-4 text-sm text-muted-foreground">{children}</p>;

/* ------------------------------- distribution ------------------------------ */

function Bar({ code, name, value, max, tone }: { code: string; name: string; value: number; max: number; tone: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 truncate font-mono text-xs text-muted-foreground" title={name}>{code}</span>
      <div className="h-2 min-w-0 flex-1" role="img" aria-label={`${name}: ${value}`}>
        <div data-bar className={cn("h-full rounded-sm", tone)} style={{ width: `${value > 0 ? Math.max((value / max) * 100, 2) : 0}%` }} />
      </div>
      <span className="w-8 shrink-0 text-right text-xs tabular-nums">{value.toLocaleString()}</span>
    </div>
  );
}

/** Zero-to-max scale under the bars, aligned with the bar track (label column 3rem, value column 2rem, gaps 0.5rem each). */
function Axis({ max }: { max: number }) {
  return (
    <div aria-hidden className="mt-1 flex justify-between border-t pt-0.5 text-xs text-muted-foreground tabular-nums" style={{ marginLeft: "3.5rem", marginRight: "2.5rem" }}>
      <span>0</span><span>{max.toLocaleString()}</span>
    </div>
  );
}

export function DepartmentDistribution({ rows }: { rows: DepartmentDistributionRow[] }) {
  const structure = [...rows].sort((a, b) => b.programs + b.sections - (a.programs + a.sections) || a.name.localeCompare(b.name)).slice(0, LIST_LIMIT);
  const students = rows.filter((r) => r.students > 0).sort((a, b) => b.students - a.students || a.name.localeCompare(b.name));
  const shownStudents = students.slice(0, LIST_LIMIT);
  const structureMax = Math.max(1, ...structure.flatMap((r) => [r.programs, r.sections]));
  const studentMax = Math.max(1, ...shownStudents.map((r) => r.students));
  return (
    <Section id="dist-title" title="Department distribution" aside={<span className="text-xs text-muted-foreground">Active entries</span>}>
      {rows.length === 0 ? (
        <Empty>No active departments yet. Add a department to see how programs, sections and students are distributed.</Empty>
      ) : (
        <div className="space-y-5 px-4 py-3">
          <GrowOnView className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold">Programs and sections</h3>
              <span className="flex items-center gap-3 text-xs text-muted-foreground">
                <span className="flex items-center gap-1"><span aria-hidden className="size-2 rounded-sm bg-primary" />Programs</span>
                <span className="flex items-center gap-1"><span aria-hidden className="size-2 rounded-sm bg-primary/35" />Sections</span>
              </span>
            </div>
            {structure.map((r) => (
              <div key={r.id} className="space-y-0.5">
                <Bar code={r.code} name={`${r.name}, programs`} value={r.programs} max={structureMax} tone="bg-primary" />
                <Bar code="" name={`${r.name}, sections`} value={r.sections} max={structureMax} tone="bg-primary/35" />
              </div>
            ))}
            <Axis max={structureMax} />
            {rows.length > structure.length && <p className="text-xs text-muted-foreground">Top {structure.length} of {rows.length} departments. <Link href="/admin/structure?tab=hierarchy&kind=departments" className={LINK}>See all</Link></p>}
          </GrowOnView>
          <GrowOnView className="space-y-1.5">
            <h3 className="text-xs font-semibold">Student profiles by department</h3>
            {shownStudents.length === 0 ? (
              <p className="text-sm text-muted-foreground">No student profile has a department yet.</p>
            ) : (
              <>
                {shownStudents.map((r) => <Bar key={r.id} code={r.code} name={`${r.name}, students`} value={r.students} max={studentMax} tone="bg-primary" />)}
                <Axis max={studentMax} />
                {students.length > shownStudents.length && <p className="text-xs text-muted-foreground">Top {shownStudents.length} of {students.length} departments with students.</p>}
              </>
            )}
          </GrowOnView>
        </div>
      )}
    </Section>
  );
}

/* ------------------------------ configuration ------------------------------ */

export function ConfigHealth({ items }: { items: HealthItem[] }) {
  return (
    <Section id="health-title" title="Configuration health" aside={items.length > 0 ? <span className="text-xs text-muted-foreground">{items.length} {items.length === 1 ? "check needs" : "checks need"} attention</span> : undefined}>
      {items.length === 0 ? (
        <p className="flex items-center gap-2 px-4 py-4 text-sm text-muted-foreground"><CircleCheck className="size-4 text-success" aria-hidden /> Every configuration check passes.</p>
      ) : (
        <ul className="divide-y">
          {items.map((i) => (
            <li key={i.id} className="flex items-start gap-3 px-4 py-2">
              <span className={cn("w-8 shrink-0 text-right text-sm font-semibold tabular-nums", i.severity === "warning" ? "text-warning" : "text-informational")}>{i.count.toLocaleString()}</span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{i.label}</p>
                <p className="text-xs text-muted-foreground">{i.explanation}</p>
              </div>
              <Link href={i.href} className={cn("shrink-0 text-xs", LINK)}>{i.action}</Link>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function AcademicConfig({ overview, can }: { overview: StructureOverview; can: OverviewCan }) {
  const { academic, years } = overview;
  const phases = [["active", "active"], ["upcoming", "upcoming"], ["completed", "completed"], ["draft", "draft"]] as const;
  return (
    <Section id="acad-title" title="Academic configuration" aside={<Link href="/admin/structure?tab=periods" className={cn("text-xs", LINK)}>Academic Periods</Link>}>
      <dl className="divide-y text-sm">
        <div className="px-4 py-2">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="font-medium">Semester definitions</dt>
            <dd className="tabular-nums">{academic.semesterDefinitions.active} <span className="text-xs text-muted-foreground">of {academic.semesterDefinitions.total} active</span></dd>
          </div>
          <p className="text-xs text-muted-foreground">Reusable and undated, defined per department. Not academic periods on their own.</p>
        </div>
        <div className="px-4 py-2">
          <div className="flex items-baseline justify-between gap-3">
            <dt className="font-medium">Semester calendars</dt>
            <dd className="tabular-nums">{academic.calendars.total} <span className="text-xs text-muted-foreground">dated</span></dd>
          </div>
          <p className="text-xs text-muted-foreground">
            {academic.calendars.total === 0 ? "A dated instance of a definition within an academic year." : phases.map(([k, label]) => `${academic.calendars[k]} ${label}`).join(" · ")}
          </p>
          {academic.definitionsWithoutCalendar > 0 && <p className="text-xs text-warning">{academic.definitionsWithoutCalendar} definition(s) have no dated calendar yet.</p>}
        </div>
        <div className="px-4 py-2">
          <dt className="font-medium">Academic years</dt>
          <dd>
            {years.length === 0 ? (
              <p className="text-xs text-muted-foreground">None yet. A year exists once its first semester calendar is saved.</p>
            ) : (
              <ul className="mt-1 space-y-0.5">
                {years.slice(0, 4).map((y) => (
                  <li key={y.academicYear} className="flex items-baseline justify-between gap-3">
                    <span className="tabular-nums">{y.academicYear}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{y.calendars} calendar(s) · {y.offerings} dated offering(s)</span>
                  </li>
                ))}
              </ul>
            )}
            {years.length > 4 && <p className="mt-0.5 text-xs text-muted-foreground">+{years.length - 4} earlier year(s) on Academic Periods.</p>}
          </dd>
        </div>
      </dl>
      {can.calendarCreate && (
        <p className="border-t px-4 py-2 text-xs"><Link href="/academic-operations/calendar?new=1" className={LINK}>Create a semester calendar</Link> <span className="text-muted-foreground">(creates the academic year if it is new)</span></p>
      )}
    </Section>
  );
}

function Ratio({ label, value, of }: { label: string; value: number; of: number }) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="text-xs tabular-nums text-muted-foreground">{value.toLocaleString()} of {of.toLocaleString()}</span>
      </div>
      <div className="h-1.5 rounded-sm bg-muted" role="img" aria-label={`${label}: ${value} of ${of}`}>
        <div data-bar className="h-full rounded-sm bg-primary" style={{ width: `${of > 0 ? (value / of) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

export function Coverage({ coverage }: { coverage: StructureOverview["coverage"] }) {
  return (
    <Section id="cov-title" title="Student and academic coverage">
      <GrowOnView className="space-y-3 px-4 py-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="text-xs text-muted-foreground">Student profiles</p>
            <p className="text-lg font-semibold tabular-nums leading-tight">{coverage.students.toLocaleString()}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Active subject offerings</p>
            <p className="text-lg font-semibold tabular-nums leading-tight">{coverage.activeOfferings.toLocaleString()}</p>
          </div>
        </div>
        <Ratio label="Students placed in a section" value={coverage.studentsPlaced} of={coverage.students} />
        <Ratio label="Active sections with students" value={coverage.sectionsWithStudents} of={coverage.activeSections} />
        <Ratio label="Active departments with a semester calendar" value={coverage.departmentsWithCalendar} of={coverage.activeDepartments} />
      </GrowOnView>
    </Section>
  );
}

export function RecentActivity({ entries }: { entries: AuditEntryView[] }) {
  return (
    <Panel>
      <Section id="activity-title" title="Recent activity" aside={<Link href="/admin/structure?tab=history" className={cn("text-xs", LINK)}>View full history</Link>}>
        {entries.length === 0 ? (
          <Empty>No structure changes recorded yet.</Empty>
        ) : (
          <ol className="divide-y">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-col gap-0.5 px-4 py-1.5 text-sm sm:flex-row sm:items-baseline sm:gap-3">
                <span className="shrink-0 font-medium sm:w-60">{AUDIT_ACTION_LABELS[e.action as AuditAction] ?? e.action}</span>
                <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{e.targetLabel ?? e.summary}{e.actorLabel ? ` · by ${e.actorLabel}` : ""}</span>
                <time dateTime={e.createdAt.toISOString()} className="shrink-0 text-xs text-muted-foreground">{formatDateTime(e.createdAt)}</time>
              </li>
            ))}
          </ol>
        )}
      </Section>
    </Panel>
  );
}
