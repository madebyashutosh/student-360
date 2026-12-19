import type { Metadata } from "next";
import Link from "next/link";
import { Award, Plus } from "lucide-react";
import { RecognitionTable } from "@/components/recognition/recognition-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Button } from "@/components/ui/button";
import { getRecognitionOptions, listRecognitions, recognitionListSchema } from "@/modules/recognition";
import { requireRecognitionPage } from "../guards";

export const metadata: Metadata = { title: "Recognition directory · Student 360" };

export default async function RecognitionDirectoryPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireRecognitionPage();
  const raw = await searchParams;
  // Unknown or malformed filters fall back to an unfiltered first page rather than an error page.
  const parsed = recognitionListSchema.safeParse(raw);
  const query = parsed.success ? parsed.data : recognitionListSchema.parse({});
  const [list, options] = await Promise.all([listRecognitions(actor, query), getRecognitionOptions(actor)]);
  const filtered = Object.keys(raw).some((k) => k !== "page" && raw[k]);
  const badges = query.categoryId ? options.badges.filter((b) => b.categoryId === query.categoryId) : options.badges;

  return (
    <>
      <PageHeader
        title={caps.student ? "My recognition" : "Recognition directory"}
        description={caps.student ? "Recognition and appreciation recorded for you." : "Recognition records within your access."}
        breadcrumbs={[{ label: "Recognition", href: caps.student ? undefined : "/recognition" }, { label: caps.student ? "My recognition" : "Directory" }]}
        actions={caps.record ? <Button asChild><Link href="/recognition/new"><Plus /> Add recognition</Link></Button> : undefined}
      />
      {!caps.student && (
        <UrlFilters
          searchLabel="Search student, ID, title or badge"
          filters={[
            { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
            { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
            { key: "categoryId", label: "Category", all: "All categories", options: options.categories.map((c) => ({ value: c.id, label: c.name })), width: "w-56" },
            { key: "badgeId", label: "Badge", all: "All badges", options: badges.map((b) => ({ value: b.id, label: b.name })), width: "w-48" },
            { key: "year", label: "Year", all: "All years", options: options.years.map((y) => ({ value: String(y), label: String(y) })), width: "w-32" },
          ]}
        />
      )}
      {list.total === 0 ? (
        <EmptyState
          icon={Award}
          title="No recognition records"
          description={filtered ? "No records match these filters." : caps.student ? "Recognition recorded for you appears here." : "Recorded recognition appears here."}
          action={caps.record && !filtered ? <Button asChild><Link href="/recognition/new">Add the first recognition</Link></Button> : undefined}
        />
      ) : (
        <div className="rounded-lg border bg-card">
          <RecognitionTable items={list.items} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/recognition/records" params={raw} />
        </div>
      )}
    </>
  );
}
