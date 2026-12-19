import type { Metadata } from "next";
import { Award } from "lucide-react";
import { CountTable } from "@/components/recognition/count-table";
import { StatGrid } from "@/components/recognition/recognition-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { UrlFilters } from "@/components/shared/url-filters";
import { getRecognitionOptions, getRecognitionOverview, overviewFilterSchema } from "@/modules/recognition";
import { requireOverviewPage } from "./guards";

export const metadata: Metadata = { title: "Recognition overview · Student 360" };

export default async function RecognitionOverviewPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireOverviewPage();
  const parsed = overviewFilterSchema.safeParse(await searchParams);
  const filter = parsed.success ? parsed.data : {};
  const [o, options] = await Promise.all([getRecognitionOverview(actor, filter), getRecognitionOptions(actor)]);
  const filtered = Object.values(filter).some(Boolean);

  return (
    <>
      <PageHeader
        title="Recognition overview"
        description={`Active recognitions within your access (${o.scopeLabel.toLowerCase()}). Withdrawn recognitions are not counted.`}
        breadcrumbs={[{ label: "Recognition" }, { label: "Overview" }]}
      />
      <UrlFilters
        searchLabel={null}
        filters={[
          { key: "year", label: "Year", all: "All years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-36" },
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
        ]}
      />
      {o.total === 0 ? (
        <EmptyState icon={Award} title={filtered ? "No recognitions match these filters" : "No recognitions yet"} description={filtered ? "Clear a filter to see more." : "Recognitions appear here once staff record them."} />
      ) : (
        <>
          <StatGrid stats={[{ label: "Total recognitions", value: o.total, hint: "Active records" }, { label: "Recognized students", value: o.recognizedStudents, hint: "At least one recognition" }, { label: "Categories used", value: o.byCategory.length }, { label: "Departments", value: o.byDepartment.length }]} />
          <div className="grid gap-4 lg:grid-cols-2">
            <CountTable title="Most frequently awarded" label="Category" rows={o.topCategories} />
            <CountTable title="By category" label="Category" rows={o.byCategory} />
            <CountTable title="By department" label="Department" rows={o.byDepartment} />
            <CountTable title="By batch" label="Batch" rows={o.byBatch} />
            <CountTable title="Trend by year" label="Year" rows={o.byYear} />
          </div>
        </>
      )}
    </>
  );
}
