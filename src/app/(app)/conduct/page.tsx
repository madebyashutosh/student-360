import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { Rise } from "@/components/academic-operations/overview/motion";
import { CountBars, KpiGroups, NoteBanner } from "@/components/conduct/dashboard/overview-panels";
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
          <Rise index={0}><KpiGroups o={o} /></Rise>
          <Rise index={1}><NoteBanner /></Rise>
          <div className="grid items-start gap-4 lg:grid-cols-2">
            <Rise index={2}><CountBars title="Reported incidents by category" rows={o.byCategory} empty="Nothing reported." caption="Number reported, not findings" tag="Most reported" /></Rise>
            <Rise index={3}><CountBars title="Reported incidents by year" rows={o.byYear} empty="Nothing reported." caption="Year the incident was reported" /></Rise>
          </div>
        </>
      )}
    </>
  );
}
