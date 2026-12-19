import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, Plus } from "lucide-react";
import { PlacementTable } from "@/components/placements/placement-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Button } from "@/components/ui/button";
import {
  PLACEMENT_STATUSES,
  PLACEMENT_STATUS_LABELS,
  VERIFICATION_LABELS,
  VERIFICATION_STATUSES,
  getPlacementOptions,
  listPlacements,
  placementListSchema,
} from "@/modules/placements";
import { requirePlacementsPage } from "../guards";

export const metadata: Metadata = { title: "Placed students · Student 360" };

export default async function PlacedStudentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requirePlacementsPage();
  const raw = await searchParams;
  // Unknown or malformed filters fall back to an unfiltered first page rather than an error page.
  const parsed = placementListSchema.safeParse(raw);
  const query = parsed.success ? parsed.data : placementListSchema.parse({});
  const [list, options] = await Promise.all([listPlacements(actor, query), getPlacementOptions(actor)]);
  const filtered = Object.keys(raw).some((k) => k !== "page" && raw[k]);
  const showPackage = list.items.some((p) => p.confidentialVisible);

  return (
    <>
      <PageHeader
        title={caps.student ? "My placements" : "Placed students"}
        description={caps.student ? "Your placement records and their verification status." : "Placement records across the institution within your access. Each row is one offer; a student with several offers appears more than once."}
        breadcrumbs={[{ label: "Placement Records", href: caps.student ? undefined : "/placements" }, { label: caps.student ? "My placements" : "Placed students" }]}
        actions={caps.record ? <Button asChild><Link href="/placements/new"><Plus /> Add placement</Link></Button> : undefined}
      />
      {!caps.student && (
        <UrlFilters
          searchLabel="Search student, ID, company or role"
          filters={[
            { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
            { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
            { key: "company", label: "Company", all: "All companies", options: options.companies.map((c) => ({ value: c.name, label: c.name })), width: "w-48" },
            { key: "offerYear", label: "Placement year", all: "All years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-40" },
            { key: "status", label: "Placement status", all: "All placement statuses", options: PLACEMENT_STATUSES.map((s) => ({ value: s, label: PLACEMENT_STATUS_LABELS[s] })), width: "w-52" },
            { key: "verificationStatus", label: "Verification status", all: "All verification statuses", options: VERIFICATION_STATUSES.map((s) => ({ value: s, label: VERIFICATION_LABELS[s] })), width: "w-56" },
          ]}
        />
      )}
      {list.total === 0 ? (
        <EmptyState
          icon={Briefcase}
          title="No placement records"
          description={filtered ? "No records match these filters." : caps.student ? "Placement records added for you appear here." : "Recorded placement outcomes appear here."}
          action={caps.record && !filtered ? <Button asChild><Link href="/placements/new">Add the first record</Link></Button> : undefined}
        />
      ) : (
        <div className="rounded-lg border bg-card">
          <PlacementTable items={list.items} showPackage={showPackage} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/placements/records" params={raw} />
        </div>
      )}
    </>
  );
}
