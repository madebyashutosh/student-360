import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { CalendarDays, Plus } from "lucide-react";
import Link from "next/link";
import { CalendarEditor } from "@/components/academic-operations/calendar-editor";
import { RoomsPanel } from "@/components/academic-operations/rooms-panel";
import { Section, formatDay } from "@/components/academic-operations/ops-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SectionTabs } from "@/components/shared/section-tabs";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { CALENDAR_STATUS_LABELS, getCalendar, getFilterOptions, getSectionDates } from "@/modules/academic-operations";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "Academic Calendar · Student 360" };

export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const { id, new: isNew } = await searchParams;
  const options = await getFilterOptions(actor);
  const editing = caps.manage && id ? await getCalendar(actor, id) : null;
  const sectionDates = editing ? await getSectionDates(actor, editing.id) : null;
  const crumbs = [{ label: "Academic Calendar", href: "/academic-operations/calendar" }];
  const structureAllowed = await canAccessModule(actor, "institution-structure", "VIEW");

  if (caps.manage && (editing || isNew)) {
    return (
      <>
        <PageHeader
          title={editing ? `${editing.departmentName} · ${editing.academicYear} · Semester ${editing.semester}` : "New semester calendar"}
          description="Dates, working days, lecture slots, weekly pattern and holidays used to auto-fill the timetable."
          breadcrumbs={[...crumbs, { label: editing ? "Edit" : "New" }]}
          actions={<HelpHint to="aoSlotPattern" />}
        />
        <CalendarEditor key={editing?.id ?? "new"} initial={editing} departments={options.departments} sections={options.sections} sectionDates={sectionDates} />
        <HelpReferences actor={actor} to={["aoCalendar", "aoSlotPattern", "aoTimetable", "aoPlans"]} />
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Academic Calendar"
        description="Each department and semester has one calendar of working days, slots and holidays (important dates)."
        breadcrumbs={crumbs}
        actions={<div className="flex items-center gap-3"><HelpHint to="aoCalendar" />{caps.manage ? <Button asChild><Link href="/academic-operations/calendar?new=1"><Plus /> New calendar</Link></Button> : null}</div>}
      />
      <SectionTabs
        label="Academic Calendar sections"
        tabs={[
          { href: "/academic-operations/calendar", label: "Terms & important dates", exact: true },
          ...(structureAllowed ? [{ href: "/admin/structure?tab=periods", label: "Academic years & semesters", active: false }] : []),
        ]}
      />
      {options.calendars.length === 0 ? (
        <EmptyState icon={CalendarDays} title="No semester calendars" description={caps.manage ? "Create a calendar to define when lectures can be scheduled." : "A coordinator has not created a calendar yet."} />
      ) : (
        <Section title={`${options.calendars.length} calendar(s)`}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Department</TableHead>
                  <TableHead>Year</TableHead>
                  <TableHead>Semester</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Scheduled lectures</TableHead>
                  {caps.manage && <TableHead className="w-20 text-right">Open</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {options.calendars.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.departmentName}</TableCell>
                    <TableCell>{c.academicYear}</TableCell>
                    <TableCell>{c.semester}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatDay(c.startDate)} – {formatDay(c.endDate)}</TableCell>
                    <TableCell><StatusBadge status={c.status === "ACTIVE" ? "success" : c.status === "LOCKED" ? "warning" : "neutral"}>{CALENDAR_STATUS_LABELS[c.status]}</StatusBadge></TableCell>
                    <TableCell className="text-right tabular-nums">{c.scheduledLectures}</TableCell>
                    {caps.manage && <TableCell className="text-right"><Link href={`/academic-operations/calendar?id=${c.id}`} className="text-sm text-informational hover:underline">Edit</Link></TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </Section>
      )}
      <RoomsPanel rooms={options.rooms} departments={options.departments} canManage={caps.manage} />
      <HelpReferences actor={actor} to={["aoCalendar", "aoSlotPattern", "aoTimetable", "aoPlans"]} />
    </>
  );
}
