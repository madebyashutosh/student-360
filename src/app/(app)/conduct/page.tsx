import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { CountTable } from "@/components/recognition/count-table";
import { StatGrid } from "@/components/conduct/conduct-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { getConductOptions, getConductOverview, overviewFilterSchema } from "@/modules/conduct";
import { requireStaffPage } from "./guards";

export const metadata: Metadata = { title: "Conduct overview · Student 360" };

export default async function ConductOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  if (!caps.statistics) redirect("/conduct/cases");
  const parsed = overviewFilterSchema.safeParse(await searchParams);
  const filter = parsed.success ? parsed.data : {};
  const [o, options] = await Promise.all([getConductOverview(actor, filter), getConductOptions(actor)]);
  const filtered = Object.values(filter).some(Boolean);

  return (
    <>
      <PageHeader
        title="Conduct overview"
        description={`Aggregate counts only (${o.scopeLabel.toLowerCase()}). A reported incident is an allegation; findings are counted only after an institutional decision is recorded.`}
        breadcrumbs={[{ label: "Conduct Records" }, { label: "Overview" }]}
      />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "year", label: "Year reported", all: "All years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-40" },
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
        ]}
      />
      {o.totalReported === 0 ? (
        <EmptyState icon={ShieldAlert} title={filtered ? "No reported incidents match these filters" : "No reported incidents"} description={filtered ? "Clear a filter to see more." : "Counts appear here once incidents are reported."} />
      ) : (
        <>
          <StatGrid stats={[{ label: "Reported incidents", value: o.totalReported, hint: "Allegations; not findings" }, { label: "Awaiting review", value: o.awaitingReview }, { label: "Under review", value: o.underReview, hint: "Includes awaiting a response" }, { label: "Closed cases", value: o.closed }]} />
          <StatGrid stats={[{ label: "Confirmed findings", value: o.confirmed, hint: "After a recorded decision" }, { label: "Not substantiated", value: o.notSubstantiated }, { label: "Inconclusive", value: o.inconclusive }]} />
          <p className="text-xs text-muted-foreground">Closed cases are also counted under their finding. These figures describe process, not individuals; no student or allegation detail is shown here.</p>
          <div className="grid gap-4 lg:grid-cols-2">
            <CountTable title="Reported incidents by category" label="Category" rows={o.byCategory} countLabel="Reported" empty="Nothing reported." />
            <CountTable title="Reported incidents by year" label="Year" rows={o.byYear} countLabel="Reported" empty="Nothing reported." />
          </div>
        </>
      )}
    </>
  );
}
