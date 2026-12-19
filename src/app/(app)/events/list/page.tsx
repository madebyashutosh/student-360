import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { EventDialog } from "@/components/events/event-dialog";
import { EventCategoryLabel, EventStatusBadge } from "@/components/events/events-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, EVENT_STATUSES, EVENT_STATUS_LABELS, eventListSchema, listEvents, recentAcademicYears } from "@/modules/events";
import { requireStaffPage } from "../guards";

export const metadata: Metadata = { title: "Events · Student 360" };

export default async function EventsListPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  const raw = await searchParams;
  const list = await listEvents(actor, eventListSchema.parse(raw));

  return (
    <>
      <PageHeader
        title="Events"
        description="Institutional events, hackathons and competitions. Create an event once and add as many students to it as needed."
        breadcrumbs={[{ label: "Events & Achievements", href: "/events" }, { label: "Events" }]}
        actions={caps.manageEvents ? <EventDialog /> : undefined}
      />
      <UrlFilters
        searchLabel="Search event, organizer or venue"
        filters={[
          { key: "category", label: "Category", all: "All categories", options: EVENT_CATEGORIES.map((c) => ({ value: c, label: EVENT_CATEGORY_LABELS[c] })), width: "w-56" },
          { key: "status", label: "Status", all: "All statuses", options: EVENT_STATUSES.map((s) => ({ value: s, label: EVENT_STATUS_LABELS[s] })), width: "w-40" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: recentAcademicYears().map((y) => ({ value: y, label: y })), width: "w-44" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={CalendarDays} title="No events found" description={raw.q || raw.category || raw.status || raw.academicYear ? "No events match these filters." : caps.manageEvents ? "Create the first event to start recording participation." : "Events appear here once they are created."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Event</TableHead><TableHead className="hidden md:table-cell">Category</TableHead><TableHead>Dates</TableHead><TableHead className="hidden lg:table-cell">Organizer</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Participants</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((e) => (
                <TableRow key={e.id}>
                  <TableCell className="max-w-64"><Link href={`/events/list/${e.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{e.name}</Link></TableCell>
                  <TableCell className="hidden md:table-cell"><EventCategoryLabel category={e.category} /></TableCell>
                  <TableCell className="whitespace-nowrap">{formatDate(e.startDate)}{e.endDate.getTime() !== e.startDate.getTime() ? ` – ${formatDate(e.endDate)}` : ""}</TableCell>
                  <TableCell className="hidden max-w-48 truncate lg:table-cell">{e.organizer}</TableCell>
                  <TableCell><EventStatusBadge status={e.status} /></TableCell>
                  <TableCell className="text-right tabular-nums">{e.participants}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/list" params={raw} />
        </div>
      )}
    </>
  );
}
