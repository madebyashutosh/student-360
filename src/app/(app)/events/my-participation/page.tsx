import type { Metadata } from "next";
import Link from "next/link";
import { Users } from "lucide-react";
import { DocCount, EventCategoryLabel, EventStatusBadge } from "@/components/events/events-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/utils";
import { PARTICIPATION_ROLE_LABELS, listParticipation, participationListSchema } from "@/modules/events";
import { requireStudentPage } from "../guards";

export const metadata: Metadata = { title: "My participation · Student 360" };

export default async function MyParticipationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireStudentPage();
  const raw = await searchParams;
  const list = await listParticipation(actor, participationListSchema.parse({ page: raw.page }));

  return (
    <>
      <PageHeader title="My participation" description="Events you took part in, as recorded by staff." breadcrumbs={[{ label: "Events & Achievements", href: "/events/my-achievements" }, { label: "My Participation" }]} />
      {list.total === 0 ? (
        <EmptyState icon={Users} title="No participation recorded yet" description="When staff record your participation in an event, it appears here." />
      ) : (
        <div className="rounded-lg border bg-card">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Event</TableHead><TableHead className="hidden md:table-cell">Category</TableHead><TableHead>Role</TableHead><TableHead className="hidden sm:table-cell">Date</TableHead><TableHead className="hidden sm:table-cell">Result</TableHead><TableHead>Event status</TableHead><TableHead className="hidden lg:table-cell">Files</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {list.items.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="max-w-64"><Link href={`/events/list/${p.event.id}`} className="block truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{p.event.name}</Link></TableCell>
                  <TableCell className="hidden md:table-cell"><EventCategoryLabel category={p.event.category} /></TableCell>
                  <TableCell>{PARTICIPATION_ROLE_LABELS[p.role]}{p.teamName && <span className="block max-w-40 truncate text-xs text-muted-foreground">{p.teamName}</span>}</TableCell>
                  <TableCell className="hidden whitespace-nowrap sm:table-cell">{formatDate(p.participationDate)}</TableCell>
                  <TableCell className="hidden max-w-48 truncate sm:table-cell">{[p.result, p.position].filter(Boolean).join(" · ") || "—"}</TableCell>
                  <TableCell><EventStatusBadge status={p.event.status} /></TableCell>
                  <TableCell className="hidden lg:table-cell"><DocCount count={p.documentCount} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/my-participation" params={raw} />
        </div>
      )}
    </>
  );
}
