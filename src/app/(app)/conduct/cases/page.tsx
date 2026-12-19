import type { Metadata } from "next";
import Link from "next/link";
import { Plus, ShieldAlert } from "lucide-react";
import { CaseTable } from "@/components/conduct/case-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Button } from "@/components/ui/button";
import { CASE_STATUSES, CASE_STATUS_LABELS, caseListSchema, getConductOptions, listCases } from "@/modules/conduct";
import { requireStaffPage } from "../guards";

export const metadata: Metadata = { title: "Confidential cases · Student 360" };

export default async function CaseDirectoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  const raw = await searchParams;
  const parsed = caseListSchema.safeParse(raw);
  const query = parsed.success ? parsed.data : caseListSchema.parse({});
  const [list, options] = await Promise.all([listCases(actor, query), getConductOptions(actor)]);
  const filtered = Object.keys(raw).some((k) => k !== "page" && raw[k]);

  return (
    <>
      <PageHeader
        title={caps.read ? "Confidential cases" : "My cases"}
        description={caps.read ? "Confidential records within your authorization. Every case you open is logged. A reported incident is an allegation until a decision is recorded." : "Incidents you reported, and cases assigned to you. You see the report and its status only."}
        breadcrumbs={[{ label: "Conduct Records" }, { label: caps.read ? "Confidential cases" : "My cases" }]}
        actions={caps.report ? <Button asChild><Link href="/conduct/new"><Plus /> Report incident</Link></Button> : undefined}
      />
      <UrlFilters
        searchLabel="Search case ID, student, ID or title"
        filters={[
          ...(caps.read
            ? [
                { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
                { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
              ]
            : []),
          { key: "categoryId", label: "Category", all: "All categories", options: options.categories.map((c) => ({ value: c.id, label: c.name })), width: "w-56" },
          { key: "status", label: "Status", all: "All statuses", options: CASE_STATUSES.map((s) => ({ value: s, label: CASE_STATUS_LABELS[s] })), width: "w-56" },
          { key: "year", label: "Incident year", all: "All years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-40" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={ShieldAlert} title="No cases" description={filtered ? "No cases match these filters." : "Cases you are authorized to see appear here."} action={caps.report && !filtered ? <Button asChild><Link href="/conduct/new">Report an incident</Link></Button> : undefined} />
      ) : (
        <div className="rounded-lg border bg-card">
          <CaseTable items={list.items} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/conduct/cases" params={raw} />
        </div>
      )}
    </>
  );
}
