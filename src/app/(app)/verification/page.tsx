import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { DateRangeFilter } from "@/components/shared/date-range-filter";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { StatGrid } from "@/components/events/events-ui";
import { BreakdownTable, VerificationStateBadge } from "@/components/verification/verification-ui";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, formatDateTime } from "@/lib/utils";
import { requireModulePage } from "@/modules/access";
import {
  RECORD_SOURCES,
  RECORD_SOURCE_LABELS,
  VERIFICATION_MODULES,
  VERIFICATION_STATES,
  VERIFICATION_STATE_LABELS,
  getVerificationOverview,
  verificationFilterSchema,
} from "@/modules/verification";

export const metadata: Metadata = { title: "Verification · Student 360" };

export default async function VerificationPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("verification", "VIEW");
  const raw = await searchParams;
  const parsed = verificationFilterSchema.safeParse(raw);
  const filter = parsed.success ? parsed.data : verificationFilterSchema.parse({});
  const o = await getVerificationOverview(actor, filter);
  const filtered = Boolean(filter.module || filter.departmentId || filter.admissionYear || filter.status || filter.source || filter.from || filter.to);
  const total = o.totals.PENDING + o.totals.VERIFIED + o.totals.REJECTED + o.totals.CORRECTION_REQUESTED;
  const keep = { module: raw.module, departmentId: raw.departmentId, admissionYear: raw.admissionYear, status: raw.status, source: raw.source, from: raw.from, to: raw.to };

  return (
    <>
      <PageHeader
        title="Verification"
        description="Student-submitted and staff-recorded records that need an institutional decision, across modules. Counts come from the records themselves; decisions are made in each module's own review screen."
        breadcrumbs={[{ label: "Governance" }, { label: "Verification" }]}
      />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "module", label: "Module", all: "All modules", options: o.modules.map((m) => ({ value: m.key, label: m.label })), width: "w-48" },
          { key: "departmentId", label: "Department", all: "All departments", options: o.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: o.admissionYears.map((y) => ({ value: String(y), label: `Batch ${y}` })), width: "w-36" },
          { key: "status", label: "Verification status", all: "All statuses", options: VERIFICATION_STATES.map((s) => ({ value: s, label: VERIFICATION_STATE_LABELS[s] })), width: "w-48" },
          { key: "source", label: "Record source", all: "All sources", options: RECORD_SOURCES.map((s) => ({ value: s, label: RECORD_SOURCE_LABELS[s] })), width: "w-48" },
        ]}
      >
        <DateRangeFilter fromLabel="Submitted from" toLabel="Submitted to" />
      </UrlFilters>

      {total === 0 ? (
        <EmptyState icon={BadgeCheck} title={filtered ? "No records match these filters" : "Nothing to verify yet"} description={filtered ? "Clear a filter to see more." : "Records appear here when students submit them or staff record them."} />
      ) : (
        <>
          <StatGrid
            stats={[
              { label: "Pending verification", value: o.totals.PENDING, hint: "Waiting for a decision" },
              { label: "Verified", value: o.totals.VERIFIED },
              { label: "Rejected", value: o.totals.REJECTED },
              { label: "Correction requested", value: o.totals.CORRECTION_REQUESTED, hint: "Waiting for the student" },
            ]}
          />
          <div className="grid gap-4 lg:grid-cols-2">
            <BreakdownTable title="By module" label="Module" rows={o.byModule} hrefFor={(r) => VERIFICATION_MODULES[r.key as keyof typeof VERIFICATION_MODULES].reviewRoute} />
            <BreakdownTable title="By department" label="Department" rows={o.byDepartment} />
          </div>

          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Records</h2>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Record</TableHead>
                    <TableHead>Student</TableHead>
                    <TableHead>Module</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead>Submitted</TableHead>
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {o.items.items.length === 0 ? (
                    <TableRow><TableCell colSpan={6} className="h-16 text-center text-muted-foreground">No records match these filters.</TableCell></TableRow>
                  ) : (
                    o.items.items.map((r) => (
                      <TableRow key={`${r.module}:${r.id}`}>
                        <TableCell className="max-w-64 truncate font-medium">
                          <Link href={r.route} className="hover:underline focus-visible:ring-2 focus-visible:ring-ring">{r.title}</Link>
                        </TableCell>
                        <TableCell className="max-w-52">
                          <span className="block truncate">{r.student.name}</span>
                          <span className="block truncate font-mono text-xs text-muted-foreground">{r.student.institutionalId ?? "—"}{r.student.department ? ` · ${r.student.department}` : ""}</span>
                        </TableCell>
                        <TableCell className="whitespace-nowrap">{VERIFICATION_MODULES[r.module].label}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{RECORD_SOURCE_LABELS[r.source]}</TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{formatDate(r.submittedAt)}</TableCell>
                        <TableCell><VerificationStateBadge status={r.status} /></TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            <Pager page={o.items.page} pageCount={o.items.pageCount} total={o.items.total} pathname="/verification" params={keep} />
          </section>

          <section className="rounded-lg border bg-card">
            <h2 className="border-b px-4 py-2.5 text-sm font-semibold">Recent verification activity</h2>
            {o.activity.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground">No verification activity yet.</p>
            ) : (
              <ul className="divide-y">
                {o.activity.map((a) => (
                  <li key={`${a.module}:${a.id}`} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-sm">
                    <div className="flex min-w-0 items-center gap-2">
                      <VerificationStateBadge status={a.to} />
                      <Link href={a.route} className="truncate font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring">{a.recordTitle}</Link>
                      <span className="hidden text-muted-foreground sm:inline">· {VERIFICATION_MODULES[a.module].label}</span>
                    </div>
                    <span className="whitespace-nowrap text-xs text-muted-foreground">{a.actor} · {formatDateTime(a.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
