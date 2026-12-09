import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { ScheduleManager } from "@/components/academic-operations/schedule-manager";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getCalendar, getFilterOptions, listLectures, listPlans, todayIso } from "@/modules/academic-operations";
import { getCaps } from "../caps";
import { EmptyState } from "@/components/shared/empty-state";
import { CalendarDays } from "lucide-react";

export const metadata: Metadata = { title: "Schedule management · Academic Operations · Student 360" };

export default async function SchedulePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "EDIT");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const options = await getFilterOptions(actor);
  const calendarId = filter.calendarId ?? options.calendars[0]?.id;
  const crumbs = [{ label: "Academic Operations", href: "/academic-operations" }, { label: "Schedule management" }];

  if (!caps.manage || !calendarId) {
    return (
      <>
        <PageHeader title="Schedule management" breadcrumbs={crumbs} actions={<HelpHint to="aoSchedule" />} />
        <EmptyState icon={CalendarDays} title={caps.manage ? "No semester calendar" : "Not available"} description={caps.manage ? "Create a semester calendar and publish a timetable before managing the schedule." : "Your role cannot change the schedule."} />
        <HelpReferences actor={actor} to={["aoSchedule", "aoTimetable", "aoCalendar"]} />
      </>
    );
  }

  const [calendar, lectures, plans] = await Promise.all([
    getCalendar(actor, calendarId),
    listLectures(actor, { ...filter, calendarId, from: filter.from ?? todayIso(), status: filter.status ?? "SCHEDULED" }),
    listPlans(actor, { dept: calendarId ? options.calendars.find((c) => c.id === calendarId)?.departmentId : undefined, semester: options.calendars.find((c) => c.id === calendarId)?.semester, academicYear: options.calendars.find((c) => c.id === calendarId)?.academicYear }),
  ]);
  const sorted = [...lectures].sort((a, b) => a.date.localeCompare(b.date) || a.startMinutes - b.startMinutes);

  return (
    <>
      <PageHeader
        title="Schedule management"
        description="Reschedule, cancel, reassign faculty and adjust plans. Upcoming scheduled lectures are shown; use the status filter for others."
        breadcrumbs={crumbs}
        actions={<HelpHint to="aoSchedule" />}
      />
      <OpsFilters options={options} keys={["calendarId", "batch", "division", "subject", "faculty", "type", "status"]} />
      <ScheduleManager
        key={calendarId}
        lectures={sorted}
        slots={calendar.slots.filter((s) => s.kind === "LECTURE")}
        rooms={options.rooms}
        faculty={options.faculty}
        plans={plans}
      />
      <HelpReferences actor={actor} to={["aoSchedule", "aoExtra", "aoTimetable", "aoChanges", "aoPlans"]} />
    </>
  );
}
