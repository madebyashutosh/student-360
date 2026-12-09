import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { CalendarDays } from "lucide-react";
import { ExtraClassesManager } from "@/components/academic-operations/extra-classes-manager";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getCalendar, getFilterOptions, listLectures, listPlans } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Extra classes · Academic Operations · Student 360" };

export default async function ExtraClassesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "EDIT");
  const caps = await getCaps(actor);
  const filter = filterSchema.parse(await searchParams);
  const options = await getFilterOptions(actor);
  const calendar = options.calendars.find((c) => c.id === filter.calendarId) ?? options.calendars[0];
  const header = <PageHeader title="Extra classes" description="Classes held outside the plan. Count one towards a planned session when it replaces a missed topic." breadcrumbs={[{ label: "Academic Operations", href: "/academic-operations" }, { label: "Extra classes" }]} actions={<HelpHint to="aoExtra" />} />;

  if (!caps.manage || !calendar) {
    return (
      <>
        {header}
        <EmptyState icon={CalendarDays} title={caps.manage ? "No semester calendar" : "Not available"} description={caps.manage ? "Create a semester calendar before adding extra classes." : "Your role cannot manage extra classes."} />
        <HelpReferences actor={actor} to={["aoExtra", "aoProgress"]} />
      </>
    );
  }

  const [detail, lectures, plans] = await Promise.all([
    getCalendar(actor, calendar.id),
    listLectures(actor, { ...filter, calendarId: calendar.id, kind: "EXTRA" }),
    listPlans(actor, { dept: calendar.departmentId, semester: calendar.semester, academicYear: calendar.academicYear }),
  ]);
  const sorted = [...lectures].sort((a, b) => b.date.localeCompare(a.date) || a.startMinutes - b.startMinutes);

  return (
    <>
      {header}
      <OpsFilters options={options} keys={["calendarId", "division", "subject", "faculty", "status"]} />
      <ExtraClassesManager
        key={calendar.id}
        lectures={sorted}
        calendar={calendar}
        slots={detail.slots.filter((s) => s.kind === "LECTURE")}
        options={options}
        plans={plans}
      />
      <HelpReferences actor={actor} to={["aoExtra", "aoSchedule", "aoProgress"]} />
    </>
  );
}
