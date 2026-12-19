import type { Metadata } from "next";
import Link from "next/link";
import { Trophy } from "lucide-react";
import { AchievementTable } from "@/components/events/achievement-table";
import { StatGrid } from "@/components/events/events-ui";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { VERIFICATION_STATUSES, VERIFICATION_STATUS_LABELS, achievementListSchema, listAchievements } from "@/modules/events";
import { requireStudentPage } from "../guards";

export const metadata: Metadata = { title: "My achievements · Student 360" };

export default async function MyAchievementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor } = await requireStudentPage();
  const raw = await searchParams;
  const [list, corrections] = await Promise.all([
    listAchievements(actor, achievementListSchema.parse(raw)),
    listAchievements(actor, achievementListSchema.parse({ status: "CORRECTION_REQUESTED", pageSize: "5" })),
  ]);
  const count = (s: string) => list.items.filter((a) => a.status === s).length;

  return (
    <>
      <PageHeader
        title="My achievements"
        description="Achievements you submitted and those recorded for you by staff. Only approved records appear on your profile."
        breadcrumbs={[{ label: "Events & Achievements" }, { label: "My Achievements" }]}
        actions={<Button asChild><Link href="/events/submit">Submit achievement</Link></Button>}
      />
      {corrections.total > 0 && (
        <Alert variant="warning">
          <AlertTitle>{corrections.total} record{corrections.total === 1 ? " needs" : "s need"} your attention</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-4">{corrections.items.map((a) => <li key={a.id}><Link href={`/events/achievements/${a.id}`} className="underline">{a.title}</Link> — {a.reviewRemarks}</li>)}</ul>
          </AlertDescription>
        </Alert>
      )}
      {list.total > 0 && !raw.status && <StatGrid stats={[{ label: "On this page", value: list.items.length }, { label: "Approved", value: count("APPROVED") }, { label: "Awaiting review", value: count("PENDING_VERIFICATION") + count("UNDER_REVIEW") }, { label: "Need correction", value: count("CORRECTION_REQUESTED") }]} />}
      <UrlFilters searchLabel="Search my achievements" filters={[{ key: "status", label: "Status", all: "All statuses", options: VERIFICATION_STATUSES.map((s) => ({ value: s, label: VERIFICATION_STATUS_LABELS[s] })), width: "w-48" }]} />
      {list.total === 0 ? (
        <EmptyState icon={Trophy} title="No achievements yet" description={raw.q || raw.status ? "No achievements match these filters." : "Submit an achievement with its certificate to have it verified and added to your profile."} action={<Button asChild><Link href="/events/submit">Submit achievement</Link></Button>} />
      ) : (
        <div className="rounded-lg border bg-card">
          <AchievementTable items={list.items} showStudent={false} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/my-achievements" params={raw} />
        </div>
      )}
    </>
  );
}
