import { ListChecks } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { HelpLabel, SCHEDULE_PACE_HELP, SYLLABUS_PACE_HELP } from "@/components/academic-operations/help-label";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters, type OpsFilterKey } from "@/components/academic-operations/ops-filters";
import { Meter, Section, StatGrid, percent, formatDay } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { StatusBadge } from "@/components/shared/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireModulePage } from "@/modules/access";
import { PAGE_SIZE, filterSchema, getFilterOptions, getSyllabusDetail, getTeachingDashboard, pageSchema, type TeachingDashboardRow } from "@/modules/academic-operations";
import { getCaps } from "../caps";
import { resolveReportFilter } from "../period";

export const metadata: Metadata = { title: "Syllabus Progress · Lecture Planning · Student 360" };

const PACE = { AHEAD: "success", ON_TRACK: "success", BEHIND: "warning", UNKNOWN: "neutral" } as const;
const PACE_LABEL = { AHEAD: "Ahead", ON_TRACK: "On track", BEHIND: "Behind", UNKNOWN: "No dated lectures" } as const;
const PACE_RANK = { BEHIND: 0, UNKNOWN: 1, ON_TRACK: 2, AHEAD: 3 } as const;

function paceText(row: TeachingDashboardRow) {
  const { gap, expectedPercent } = row.pace;
  if (gap === null) return "Unknown until the planned lectures are scheduled";
  const points = Math.abs(gap);
  return `${points} point${points === 1 ? "" : "s"} ${gap < 0 ? "behind" : gap > 0 ? "ahead of" : "on"} the plan (expected ${percent(expectedPercent)})`;
}

const SyllabusPaceLabel = () => <HelpLabel label="Syllabus pace" help={SYLLABUS_PACE_HELP} className="text-xs text-muted-foreground" />;

async function PlanDetail({ planId }: { planId: string }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const { teaching, records } = await getSyllabusDetail(actor, planId);
  const rows = (await getTeachingDashboard(actor, filterSchema.parse({ plan: planId }))).rows[0];
  const live = teaching.topics.filter((t) => !t.archived);
  return (
    <>
      <PageHeader
        title={rows ? `${rows.subjectCode} · Section ${rows.sectionName}` : "Syllabus progress"}
        description={rows ? `${rows.subjectName} · ${rows.programLabel} · Semester ${rows.semester} · ${rows.facultyName}` : undefined}
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Syllabus Progress", href: "/academic-operations/teaching" }, { label: rows ? rows.subjectCode : "Plan" }]}
        actions={<HelpHint to="aoSyllabus" />}
      />
      {rows && (
        <StatGrid
          stats={[
            { label: "Syllabus coverage", value: percent(rows.coverage.percent), hint: `${rows.coverage.completed} of ${rows.coverage.total} subtopics${rows.coverage.usesPartial ? " (partial sessions weighted)" : ""}` },
            { label: "Syllabus pace", value: PACE_LABEL[rows.pace.status], hint: paceText(rows), help: SYLLABUS_PACE_HELP },
            { label: "Schedule completion", value: percent(rows.schedule.percent), hint: `${rows.schedule.completed}/${rows.schedule.scheduled} lectures held` },
            { label: "Topics complete", value: `${rows.completedTopics} / ${rows.counts.topics}`, hint: `${rows.completedModules} of ${rows.counts.modules} modules` },
            { label: "Out of order", value: String(rows.outOfOrder), hint: `${rows.differentLecture} taught in a different lecture` },
          ]}
        />
      )}
      <Section title="Topics and subtopics">
        {live.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">This plan has no syllabus structure.</p>
        ) : (
          <div className="divide-y">
            {live.map((t) => (
              <div key={t.id} className="px-4 py-3">
                <h3 className="text-sm font-semibold">{t.moduleTitle ? <span className="text-muted-foreground">{t.moduleTitle} · </span> : null}{t.name}</h3>
                <Table>
                  <TableHeader><TableRow><TableHead>Subtopic</TableHead><TableHead>Planned lecture</TableHead><TableHead>Status</TableHead><TableHead>Taught</TableHead><TableHead>Recorded by</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {t.subtopics.filter((s) => !s.archived).map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="max-w-64 truncate">{s.name}</TableCell>
                        <TableCell className="tabular-nums">{s.plannedLecture ? `Lecture ${s.plannedLecture}` : "—"}{s.plannedDate ? <span className="text-xs text-muted-foreground"> · {formatDay(s.plannedDate)}</span> : null}</TableCell>
                        <TableCell>
                          {s.done ? <StatusBadge status="success">Complete</StatusBadge> : s.partialSessions > 0 ? <StatusBadge status="pending">{s.partialSessions}/{s.expectedSessions} sessions</StatusBadge> : <StatusBadge status="neutral">Not taught</StatusBadge>}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-xs">{s.doneDate ? formatDay(s.doneDate) : "—"}{s.differentLecture ? " · different lecture" : ""}</TableCell>
                        <TableCell className="max-w-40 truncate text-xs">{s.doneBy ?? "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title={`Completion records (${records.length})`}>
        {records.length === 0 ? (
          <p className="px-4 py-6 text-sm text-muted-foreground">Nothing has been recorded yet. Faculty record the subtopics they taught when they complete a class.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Subtopic</TableHead><TableHead>Topic</TableHead><TableHead>Taught</TableHead><TableHead>Class</TableHead><TableHead>Record</TableHead><TableHead>By</TableHead><TableHead>Note</TableHead></TableRow></TableHeader>
              <TableBody>
                {records.map((r) => (
                  <TableRow key={r.id} className={r.voided ? "text-muted-foreground" : undefined}>
                    <TableCell className="max-w-56 truncate">{r.subtopic}</TableCell>
                    <TableCell className="max-w-40 truncate">{r.topic}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{formatDay(r.actualDate)}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{formatDay(r.lectureDate)}{r.lectureKind === "EXTRA" ? " · extra class" : ""}</TableCell>
                    <TableCell>{r.voided ? <StatusBadge status="error">Voided</StatusBadge> : r.isFinal ? <StatusBadge status="success">Complete</StatusBadge> : <StatusBadge status="pending">One session</StatusBadge>}</TableCell>
                    <TableCell className="max-w-40 truncate text-xs">{r.completedBy}</TableCell>
                    <TableCell className="max-w-72 whitespace-normal text-xs">{r.voided ? `Voided by ${r.voided.by}${r.voided.reason ? `: ${r.voided.reason}` : ""}` : (r.note ?? "—")}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
      <HelpReferences actor={actor} to={["aoSyllabus", "aoPaceStatus", "aoProgress"]} />
    </>
  );
}

export default async function TeachingProgressPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  if (!caps.staff) redirect("/academic-operations/timetable");
  const raw = await searchParams;
  if (raw.plan && /^[0-9a-f-]{36}$/i.test(raw.plan)) return <PlanDetail planId={raw.plan} />;

  const options = await getFilterOptions(actor);
  const { filter, defaults } = resolveReportFilter(raw, options);
  const { page } = pageSchema.parse({ page: raw.page });
  const dash = await getTeachingDashboard(actor, filter);
  const keys: OpsFilterKey[] = caps.facultyOnly ? ["academicYear", "semester", "section", "subject"] : ["academicYear", "semester", "dept", "program", "section", "subject", "faculty"];
  const all = [...dash.rows].sort((a, b) => PACE_RANK[a.pace.status] - PACE_RANK[b.pace.status] || a.programLabel.localeCompare(b.programLabel) || a.sectionName.localeCompare(b.sectionName) || a.subjectCode.localeCompare(b.subjectCode));
  const rows = all.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const sum = (pick: (r: TeachingDashboardRow) => number) => all.reduce((a, r) => a + pick(r), 0);

  return (
    <>
      <PageHeader
        title="Syllabus Progress"
        description="Subtopic coverage by section and subject, from the records faculty make when they complete a class. Syllabus pace is separate from Schedule pace."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Syllabus Progress" }]}
        actions={<HelpHint to="aoSyllabus" />}
      />
      <OpsFilters options={options} keys={keys} defaults={defaults} />
      {all.length === 0 ? (
        <EmptyState icon={ListChecks} title="No teaching plans to report on" description={dash.unstructuredPlans ? `${dash.unstructuredPlans} section plan(s) in scope use a flat session list and have no syllabus structure.` : "Syllabus progress appears once a section plan is created from a published teaching plan."} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Syllabus coverage", value: percent(dash.summary.coveragePercent), hint: `${dash.summary.completed} of ${dash.summary.subtopics} subtopics` },
              { label: "Completed / pending subtopics", value: `${dash.summary.completed} / ${dash.summary.subtopics - dash.summary.completed}`, hint: `${sum((r) => r.completedTopics)} topics · ${sum((r) => r.completedModules)} modules complete` },
              { label: "Syllabus pace", value: `${all.filter((r) => r.pace.status === "BEHIND").length} behind`, hint: `${dash.summary.atRisk} plan(s) at risk`, help: SYLLABUS_PACE_HELP },
              { label: "Out of order / different lecture", value: `${sum((r) => r.outOfOrder)} / ${sum((r) => r.differentLecture)}`, hint: "Taught early, or in another lecture" },
              { label: "Lectures held", value: `${sum((r) => r.schedule.completed)} / ${sum((r) => r.schedule.scheduled)}`, hint: "Schedule completion" },
            ]}
          />
          <Section title={`Sections and subjects (${all.length})`}>
            <div className="divide-y">
              {rows.map((r) => (
                <div key={r.planId} className="grid gap-3 px-4 py-3 md:grid-cols-[minmax(12rem,1.2fr)_1fr_1fr_1fr] md:items-center">
                  <div className="min-w-0">
                    <Link href={`/academic-operations/teaching?plan=${r.planId}`} className="block truncate text-sm font-medium hover:underline"><span className="font-mono text-xs">{r.subjectCode}</span> {r.subjectName}</Link>
                    <p className="truncate text-xs text-muted-foreground">Section {r.sectionName} · {r.programLabel} · Semester {r.semester} · {r.facultyName}</p>
                    {r.atRisk.length > 0 && <p className="truncate text-xs text-warning" title={r.atRisk.join("; ")}>{r.atRisk[0]}</p>}
                  </div>
                  <div className="space-y-1"><p className="text-xs text-muted-foreground">Syllabus coverage · {r.coverage.completed}/{r.coverage.total} subtopics{r.coverage.usesPartial ? " (partial sessions weighted)" : ""}</p><Meter total={100} segments={[{ value: r.coverage.percent ?? 0, className: "bg-chart-active" }]} label={`Coverage ${percent(r.coverage.percent)}`} /><p className="text-sm font-semibold tabular-nums">{percent(r.coverage.percent)}</p></div>
                  <div className="space-y-1"><p className="text-xs text-muted-foreground">Lectures held · {r.schedule.completed}/{r.schedule.scheduled}</p><Meter total={100} segments={[{ value: r.schedule.percent ?? 0, className: "bg-chart-3/70" }]} label={`Lectures held ${percent(r.schedule.percent)}`} /><p className="text-sm font-semibold tabular-nums">{percent(r.schedule.percent)}</p></div>
                  <div className="space-y-1"><SyllabusPaceLabel /><div><StatusBadge status={PACE[r.pace.status]}>{PACE_LABEL[r.pace.status]}</StatusBadge></div><p className="text-xs text-muted-foreground">{paceText(r)}</p></div>
                </div>
              ))}
            </div>
            <Pager page={page} pageCount={Math.ceil(all.length / PAGE_SIZE)} total={all.length} pathname="/academic-operations/teaching" params={raw} />
          </Section>
          {dash.unstructuredPlans > 0 && <p className="text-xs text-muted-foreground">{dash.unstructuredPlans} section plan(s) in scope follow a flat session list and are not included; see Progress (<HelpLabel label="Schedule pace" help={SCHEDULE_PACE_HELP} />).</p>}
        </>
      )}
      <HelpReferences actor={actor} to={["aoSyllabus", "aoPaceStatus", "aoProgress"]} />
    </>
  );
}
