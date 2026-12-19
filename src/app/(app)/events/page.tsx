import type { Metadata } from "next";
import Link from "next/link";
import { Panel, StatGrid, StudentLink } from "@/components/events/events-ui";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dashboardFilterSchema, getEventsDashboard, getEventsOptions, type CountRow } from "@/modules/events";
import { requireStaffPage } from "./guards";

export const metadata: Metadata = { title: "Events & Achievements · Student 360" };

function Breakdown({ title, first, rows }: { title: string; first: string; rows: CountRow[] }) {
  return (
    <Panel title={title}>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{first}</TableHead>
            <TableHead className="text-right">Students</TableHead>
            <TableHead className="text-right">Participation</TableHead>
            <TableHead className="text-right">Verified achievements</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.key}>
              <TableCell className="max-w-56 truncate">{r.label}</TableCell>
              <TableCell className="text-right tabular-nums">{r.students}</TableCell>
              <TableCell className="text-right tabular-nums">{r.participations}</TableCell>
              <TableCell className="text-right tabular-nums">{r.achievements}</TableCell>
            </TableRow>
          ))}
          {rows.length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">No data</TableCell></TableRow>}
        </TableBody>
      </Table>
    </Panel>
  );
}

export default async function EventsOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireStaffPage();
  const filter = dashboardFilterSchema.parse(await searchParams);
  const [dash, options] = await Promise.all([getEventsDashboard(actor, filter), getEventsOptions(actor)]);
  const maxCategory = Math.max(1, ...dash.byCategory.map((c) => c.count));

  return (
    <>
      <PageHeader title="Events & Achievements" description={`Participation and verified achievements. Showing: ${dash.scopeLabel.toLowerCase()}. Figures count verified records only.`} breadcrumbs={[{ label: "Events & Achievements" }]} />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-56" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-40" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: options.academicYears.map((y) => ({ value: y, label: y })), width: "w-44" },
        ]}
      />
      <StatGrid
        stats={[
          { label: "Events conducted", value: dash.eventsConducted, hint: `${dash.upcomingEvents} upcoming` },
          { label: "Student participation records", value: dash.participationRecords, hint: "Verified" },
          { label: "Verified achievements", value: dash.verifiedAchievements, hint: "Approved records" },
          ...(dash.pendingVerifications !== null ? [{ label: "Pending verifications", value: dash.pendingVerifications, hint: "Pending or under review" }] : []),
          { label: "Awards and recognitions", value: dash.awardsAndRecognitions, hint: "Awards, academic, leadership, contribution" },
        ]}
      />
      {dash.pendingVerifications ? <p className="text-sm"><Link href="/events/queue" className="text-informational hover:underline">Open the verification queue</Link> to review {dash.pendingVerifications} pending record{dash.pendingVerifications === 1 ? "" : "s"}.</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        <Breakdown title="Department-wise participation" first="Department" rows={dash.byDepartment} />
        <Breakdown title="Batch-wise participation" first="Batch" rows={dash.byBatch} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Achievements by category">
          {dash.byCategory.length === 0 ? <p className="p-4 text-sm text-muted-foreground">No verified achievements yet.</p> : (
            <ul className="space-y-2 p-4">
              {dash.byCategory.map((c) => (
                <li key={c.key} className="grid grid-cols-[10rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <span className="truncate">{c.label}</span>
                  <span className="h-2 rounded-sm bg-muted" aria-hidden><span className="block h-full rounded-sm bg-informational" style={{ width: `${(c.count / maxCategory) * 100}%` }} /></span>
                  <span className="text-right tabular-nums">{c.count}</span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="Top participating students">
          {dash.topStudents.length === 0 ? <p className="p-4 text-sm text-muted-foreground">Students appear here once they have verified achievements.</p> : (
            <ol className="divide-y">
              {dash.topStudents.map((t, i) => (
                <li key={t.student.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex min-w-0 items-center gap-3"><span className="w-5 text-right text-xs text-muted-foreground tabular-nums">{i + 1}</span><StudentLink student={t.student} /></div>
                  <span className="shrink-0 text-xs text-muted-foreground">{t.verifiedAchievements} verified · {t.participations} events</span>
                </li>
              ))}
            </ol>
          )}
          <p className="border-t px-4 py-2 text-xs text-muted-foreground">Ordered by verified achievements, then events participated in.</p>
        </Panel>
      </div>
    </>
  );
}
