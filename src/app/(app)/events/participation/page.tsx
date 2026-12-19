import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { DocCount, EventCategoryLabel, StudentLink } from "@/components/events/events-ui";
import { AddParticipantsDialog, EditParticipationDialog } from "@/components/events/participation-dialog";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { EVENT_CATEGORIES, EVENT_CATEGORY_LABELS, PARTICIPATION_ROLES, PARTICIPATION_ROLE_LABELS, listParticipation, participationListSchema, recentAcademicYears } from "@/modules/events";
import { requireStaffPage } from "../guards";

export const metadata: Metadata = { title: "Participation records · Student 360" };

export default async function ParticipationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  const raw = await searchParams;
  const list = await listParticipation(actor, participationListSchema.parse(raw));

  return (
    <>
      <PageHeader
        title="Participation records"
        description="Which students took part in which events, in what role and with what result."
        breadcrumbs={[{ label: "Events & Achievements", href: "/events" }, { label: "Participation records" }]}
        actions={caps.record ? <AddParticipantsDialog /> : undefined}
      />
      <UrlFilters
        searchLabel="Search student or event"
        filters={[
          { key: "eventCategory", label: "Event category", all: "All event categories", options: EVENT_CATEGORIES.map((c) => ({ value: c, label: EVENT_CATEGORY_LABELS[c] })), width: "w-56" },
          { key: "role", label: "Role", all: "All roles", options: PARTICIPATION_ROLES.map((r) => ({ value: r, label: PARTICIPATION_ROLE_LABELS[r] })), width: "w-52" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: recentAcademicYears().map((y) => ({ value: y, label: y })), width: "w-44" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={Users} title="No participation records" description={raw.q || raw.eventCategory || raw.role || raw.academicYear ? "No records match these filters." : "Participation recorded against events appears here."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Student</TableHead><TableHead>Event</TableHead><TableHead className="hidden md:table-cell">Category</TableHead><TableHead>Role</TableHead><TableHead className="hidden sm:table-cell">Date</TableHead><TableHead className="hidden lg:table-cell">Result</TableHead><TableHead className="hidden lg:table-cell">Files</TableHead>{caps.record && <TableHead className="w-10"><span className="sr-only">Actions</span></TableHead>}</TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-52"><StudentLink student={p.student} /></TableCell>
                  <TableCell className="max-w-56"><Link href={`/events/list/${p.event.id}`} className="block truncate hover:underline focus-visible:ring-2 focus-visible:ring-ring">{p.event.name}</Link></TableCell>
                  <TableCell className="hidden md:table-cell"><EventCategoryLabel category={p.event.category} /></TableCell>
                  <TableCell>{PARTICIPATION_ROLE_LABELS[p.role]}{p.teamName && <span className="block max-w-40 truncate text-xs text-muted-foreground">{p.teamName}</span>}</TableCell>
                  <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(p.participationDate)}</TableCell>
                  <TableCell className="hidden max-w-48 truncate lg:table-cell">{[p.result, p.position].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell className="hidden lg:table-cell"><DocCount count={p.documentCount} /></TableCell>
                  {caps.record && <TableCell><EditParticipationDialog participation={p} canDelete={caps.manageEvents} /></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/participation" params={raw} />
        </div>
      )}
    </>
  );
}
