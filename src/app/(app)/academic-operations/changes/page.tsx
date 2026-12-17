import { History } from "lucide-react";
import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { HistoryFilters } from "@/components/academic-operations/history-filters";
import { OpsFilters } from "@/components/academic-operations/ops-filters";
import { Section } from "@/components/academic-operations/ops-ui";
import { ChangesTable } from "@/components/academic-operations/progress-tables";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { requireModulePage } from "@/modules/access";
import { filterSchema, getFilterOptions, historyQuerySchema, listHistoryPage, pageSchema } from "@/modules/academic-operations";

export const metadata: Metadata = { title: "Change History · Lecture Planning · Student 360" };

const PAGE_SIZE = 50;

export default async function ChangesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const raw = await searchParams;
  const { page } = pageSchema.parse({ page: raw.page });
  const query = historyQuerySchema.parse(raw);
  const { section, subject } = filterSchema.parse(raw);
  const [history, options] = await Promise.all([listHistoryPage(actor, { ...query, section, subject }, { page, pageSize: PAGE_SIZE }), getFilterOptions(actor)]);
  const filtered = !!(query.category || query.from || query.to || section || subject);

  return (
    <>
      <PageHeader
        title="Change History"
        description="Every schedule event once: timetable generation, draft edits and publication, calendar changes and imports, class additions, rescheduling, cancellation, restoration, completion, faculty and room changes, conversions and syllabus corrections."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Change History" }]}
        actions={<HelpHint to="aoChanges" />}
      />
      <HistoryFilters />
      <OpsFilters options={options} keys={["section", "subject"]} keep={["category", "from", "to"]} />
      {history.total === 0 ? (
        <EmptyState icon={History} title={filtered ? "No changes match" : "No changes recorded"} description={filtered ? "Try another category or date range." : "Schedule changes show up here as soon as they are made."} />
      ) : (
        <Section title={`${history.total.toLocaleString()} change(s)`}>
          <div className="overflow-x-auto"><ChangesTable changes={history.rows} /></div>
          <Pager page={history.page} pageCount={Math.ceil(history.total / history.pageSize)} total={history.total} pathname="/academic-operations/changes" params={raw} />
        </Section>
      )}
      <HelpReferences actor={actor} to={["aoChanges", "aoTimetable", "aoOverview"]} />
    </>
  );
}
