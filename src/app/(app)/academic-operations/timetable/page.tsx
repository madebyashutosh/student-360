import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { TimetableGenerator } from "@/components/academic-operations/timetable-generator";
import { TimetableToolbar, type TimetableView } from "@/components/academic-operations/timetable-toolbar";
import { DayAgenda, SemesterView, WeekView } from "@/components/academic-operations/timetable-views";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getDraft, getFilterOptions, latestPublished, listLectures, todayIso } from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Timetable · Lecture Planning · Student 360" };

const isView = (v: string | undefined): v is TimetableView => v === "semester" || v === "week" || v === "day";

export default async function TimetablePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const raw = await searchParams;
  const filter = filterSchema.parse(raw);
  const view: TimetableView = isView(raw.view) ? raw.view : "week";
  const date = filterSchema.shape.from.parse(raw.date) ?? todayIso();

  const options = await getFilterOptions(actor);
  // Staff browse one semester calendar at a time; students see their section across calendars.
  const calendarId = filter.calendarId ?? (caps.staff ? options.calendars[0]?.id : undefined);
  const calendar = options.calendars.find((c) => c.id === calendarId);

  const range =
    view === "day" ? { start: date, end: date } : view === "week" ? { start: weekStart(date), end: addDays(weekStart(date), 6) } : calendar ? { start: calendar.startDate, end: calendar.endDate } : null;
  const lectures = await listLectures(actor, { ...filter, calendarId, ...(range ? { from: range.start, to: range.end } : {}) });
  const semesterRange = range ?? (lectures.length ? { start: lectures.map((l) => l.date).sort()[0], end: lectures.map((l) => l.date).sort().at(-1) ?? date } : null);
  const draft = caps.manage && calendarId ? await getDraft(actor, calendarId) : null;
  const published = caps.manage && calendarId ? await latestPublished(actor, calendarId) : null;

  const query = (patch: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries(raw).flatMap(([k, v]) => (v ? [[k, v]] : [])));
    for (const [k, v] of Object.entries(patch)) q.set(k, v);
    return `/academic-operations/timetable?${q.toString()}`;
  };
  const showFaculty = caps.staff;

  return (
    <>
      <PageHeader
        title="Timetable"
        description={caps.staff ? "Published lectures by semester, week or day. Filter by section, subject or faculty." : "Your section’s upcoming Theory and Practical lectures."}
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Timetable" }]}
        actions={<HelpHint to="aoTimetable" />}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <TimetableToolbar view={view} date={date} />
      </div>
      <OpsFilters options={options} keep={["view", "date"]} keys={caps.staff ? ["calendarId", "dept", "program", "section", "subject", "faculty", "type", "status"] : ["subject", "type"]} />
      {caps.manage && calendar && <TimetableGenerator key={calendar.id + (draft?.id ?? "")} calendarId={calendar.id} calendarLabel={`${calendar.departmentName} · ${calendar.academicYear} · Sem ${calendar.semester}`} initial={draft} sections={options.sections.filter((s) => s.departmentId === calendar.departmentId).map((s) => ({ id: s.id, label: s.label }))} latestPublished={published} />}
      {lectures.length === 0 && view !== "week" && view !== "day" ? (
        <EmptyState icon={CalendarDays} title="No lectures scheduled" description={caps.staff ? "Generate and publish a draft timetable to schedule lectures." : "No lectures have been scheduled for your section yet."} />
      ) : view === "semester" && semesterRange ? (
        <SemesterView lectures={lectures} range={semesterRange} dayHref={(d) => query({ view: "day", date: d })} />
      ) : view === "day" ? (
        <DayAgenda date={date} lectures={lectures} showFaculty={showFaculty} />
      ) : (
        <WeekView start={weekStart(date)} lectures={lectures} showFaculty={showFaculty} />
      )}
      <HelpReferences actor={actor} to={caps.manage ? ["aoTimetable", "aoPublish", "aoCalendar", "aoSchedule", "aoProgress"] : ["aoTimetable", "aoOverview", "aoProgress"]} />
    </>
  );
}
