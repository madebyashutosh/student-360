import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { AchievementTable } from "@/components/events/achievement-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { ACHIEVEMENT_CATEGORIES, ACHIEVEMENT_CATEGORY_LABELS, getEventsOptions, listVerificationQueue, queueQuerySchema } from "@/modules/events";
import { cn } from "@/lib/utils";
import { requireStaffPage } from "../guards";
import { denyAccess } from "@/modules/access";

export const metadata: Metadata = { title: "Verification queue · Student 360" };

export default async function QueuePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  if (!caps.verify) return denyAccess();
  const raw = await searchParams;
  const query = queueQuerySchema.parse(raw);
  const [list, options] = await Promise.all([listVerificationQueue(actor, query), getEventsOptions(actor)]);
  const tab = (view: "open" | "decided", label: string) => (
    <Link href={`/events/queue${view === "open" ? "" : "?view=decided"}`} aria-current={query.view === view ? "page" : undefined} className={cn("rounded-md border px-3 py-1 text-sm focus-visible:ring-2 focus-visible:ring-ring", query.view === view ? "border-informational bg-informational/10 font-medium" : "text-muted-foreground hover:text-foreground")}>{label}</Link>
  );

  return (
    <>
      <PageHeader
        title="Verification queue"
        description={query.view === "open" ? "Submissions waiting for a decision, oldest first. Open a record to inspect its details and documents." : "Earlier decisions, newest first, with the reviewer's remarks on each record."}
        breadcrumbs={[{ label: "Events & Achievements", href: "/events" }, { label: "Verification queue" }]}
      />
      <div className="flex gap-2">{tab("open", "Awaiting review")}{tab("decided", "Previous decisions")}</div>
      <UrlFilters
        searchLabel="Search title, event or student"
        filters={[
          { key: "category", label: "Category", all: "All categories", options: ACHIEVEMENT_CATEGORIES.map((c) => ({ value: c, label: ACHIEVEMENT_CATEGORY_LABELS[c] })), width: "w-52" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: options.academicYears.map((y) => ({ value: y, label: y })), width: "w-44" },
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={ShieldCheck} title={query.view === "open" ? "Nothing is waiting for review" : "No decisions yet"} description={query.view === "open" ? "New student submissions and staff records that need a second reviewer appear here." : "Approved, rejected and correction-requested records appear here."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <AchievementTable items={list.items} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/queue" params={raw} />
        </div>
      )}
    </>
  );
}
