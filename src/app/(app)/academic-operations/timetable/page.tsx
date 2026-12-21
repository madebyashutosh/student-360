import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters, type OpsFilterKey } from "@/components/academic-operations/ops-filters";
import { TimetableToolbar, type TimetableView } from "@/components/academic-operations/timetable-toolbar";
import { TimetableWorkspace } from "@/components/academic-operations/timetable-workspace";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getDraft, getFilterOptions, getTimetable, latestPublished, listLectures, listPlans, todayIso } from "@/modules/academic-operations";
import { addDays, weekStart } from "@/modules/academic-operations/engine";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Timetable · Lecture Planning · Student 360" };

const VIEWS: readonly string[] = ["week", "day", "month", "semester"];
const isView = (v: string | undefined): v is TimetableView => !!v && VIEWS.includes(v);

export default async function TimetablePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const raw = await searchParams;
  const filter = filterSchema.parse(raw);
  const view: TimetableView = isView(raw.view) ? raw.view : "week";
  const today = todayIso();
  const date = filterSchema.shape.from.parse(raw.date) ?? today;

  const options = await getFilterOptions(actor);
  // Staff browse one semester calendar at a time; students see their own section across calendars.
  const matching = options.calendars.filter((c) => (!filter.dept || c.departmentId === filter.dept) && (!filter.academicYear || c.academicYear === filter.academicYear) && (!filter.semester || c.semester === filter.semester));
  // Without a choice, open the calendar that is running on the viewed date (not an upcoming or finished one).
  const running = matching.find((c) => c.startDate <= date && date <= c.endDate);
  const calendar = caps.staff ? (matching.find((c) => c.id === filter.calendarId) ?? running ?? matching[0]) : undefined;

  const monthStart = `${date.slice(0, 7)}-01`;
  const monthEnd = addDays(`${shift(monthStart)}`, -1);
  const range =
    view === "day"
      ? { start: date, end: date }
      : view === "week"
        ? { start: weekStart(date), end: addDays(weekStart(date), 6) }
        : view === "month"
          ? { start: weekStart(monthStart), end: addDays(weekStart(monthEnd), 6) }
          : calendar
            ? { start: calendar.startDate, end: calendar.endDate }
            : { start: addDays(today, -180), end: addDays(today, 180) };

  const data = await getTimetable(actor, { ...filter, calendarId: calendar?.id, from: undefined, to: undefined }, range);
  const manageCalendar = caps.manage ? calendar : undefined;
  const [plans, draft, published, overdue] = await Promise.all([
    manageCalendar ? listPlans(actor, { dept: manageCalendar.departmentId, semester: manageCalendar.semester, academicYear: manageCalendar.academicYear }) : [],
    manageCalendar ? getDraft(actor, manageCalendar.id) : null,
    manageCalendar ? latestPublished(actor, manageCalendar.id) : null,
    caps.complete && !caps.manage ? listLectures(actor, { status: "SCHEDULED", to: addDays(today, -1), calendarId: calendar?.id }) : [],
  ]);

  const keys: OpsFilterKey[] = caps.facultyOnly
    ? ["calendarId", "academicYear", "semester", "subject", "kind", "type", "status"]
    : caps.staff
      ? ["calendarId", "academicYear", "semester", "dept", "program", "section", "subject", "faculty", "kind", "type", "status"]
      : ["subject", "kind", "type"];
  const title = caps.facultyOnly ? "My classes" : "Timetable";

  return (
    <>
      <PageHeader
        title={title}
        description={
          caps.facultyOnly
            ? "Your classes. Open one to mark it completed, record what you taught or report an issue."
            : caps.manage
              ? "The one place to view, schedule and change classes. Open a class for its details and actions."
              : caps.staff
                ? "Classes of your department by week, day, month or semester."
                : "Your section’s classes: Theory and Practical, required and extra."
        }
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: title }]}
        actions={<HelpHint to="aoTimetable" />}
      />
      <TimetableToolbar view={view} date={date} />
      <OpsFilters options={options} keep={["view", "date"]} keys={keys} />
      <TimetableWorkspace
        key={`${view}|${calendar?.id ?? ""}`}
        view={view}
        date={date}
        today={today}
        data={data}
        options={options}
        caps={{ manage: caps.manage, staff: caps.staff, facultyOnly: caps.facultyOnly }}
        plans={plans}
        calendarContext={manageCalendar ? { calendarId: manageCalendar.id, departmentId: manageCalendar.departmentId, academicYear: manageCalendar.academicYear, semester: manageCalendar.semester } : null}
        weekStartDate={weekStart(date)}
        semesterRange={view === "semester" ? range : null}
        draft={draft}
        latestPublished={published}
        sections={manageCalendar ? options.sections.filter((s) => s.departmentId === manageCalendar.departmentId).map((s) => ({ id: s.id, label: s.label })) : []}
        overdue={overdue.slice(0, 20)}
      />
      <HelpReferences actor={actor} to={caps.manage ? ["aoTimetable", "aoAddClass", "aoPublish", "aoCalendar", "aoProgress"] : ["aoTimetable", "aoProgress"]} />
    </>
  );
}

/** First day of the month after the given first-of-month date. */
function shift(firstOfMonth: string): string {
  const d = new Date(`${firstOfMonth}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + 1);
  return d.toISOString().slice(0, 10);
}
