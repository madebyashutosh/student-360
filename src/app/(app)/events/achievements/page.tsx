import type { Metadata } from "next";
import { Trophy } from "lucide-react";
import { AchievementDialog } from "@/components/events/achievement-form";
import { AchievementTable } from "@/components/events/achievement-table";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { Pager } from "@/components/shared/pager";
import { UrlFilters } from "@/components/shared/url-filters";
import {
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENT_CATEGORY_LABELS,
  ACHIEVEMENT_LEVELS,
  ACHIEVEMENT_LEVEL_LABELS,
  VERIFICATION_STATUSES,
  VERIFICATION_STATUS_LABELS,
  achievementListSchema,
  getEventsOptions,
  listAchievements,
} from "@/modules/events";
import { requireStaffPage } from "../guards";

export const metadata: Metadata = { title: "Achievement records · Student 360" };

export default async function AchievementsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { actor, caps } = await requireStaffPage();
  const raw = await searchParams;
  const [list, options] = await Promise.all([listAchievements(actor, achievementListSchema.parse(raw)), getEventsOptions(actor)]);
  const filtered = Object.keys(raw).some((k) => k !== "page" && raw[k]);

  return (
    <>
      <PageHeader
        title="Achievement records"
        description="Student-submitted and staff-created achievements. Unverified records are visible only to staff who may record or verify them."
        breadcrumbs={[{ label: "Events & Achievements", href: "/events" }, { label: "Achievement records" }]}
        actions={caps.record ? <AchievementDialog mode="create" staff /> : undefined}
      />
      <UrlFilters
        searchLabel="Search title, event or student"
        filters={[
          { key: "category", label: "Category", all: "All categories", options: ACHIEVEMENT_CATEGORIES.map((c) => ({ value: c, label: ACHIEVEMENT_CATEGORY_LABELS[c] })), width: "w-52" },
          { key: "level", label: "Level", all: "All levels", options: ACHIEVEMENT_LEVELS.map((l) => ({ value: l, label: ACHIEVEMENT_LEVEL_LABELS[l] })), width: "w-40" },
          { key: "status", label: "Status", all: "All statuses", options: VERIFICATION_STATUSES.map((s) => ({ value: s, label: VERIFICATION_STATUS_LABELS[s] })), width: "w-48" },
          { key: "source", label: "Source", all: "All sources", options: [{ value: "STUDENT", label: "Student-submitted" }, { value: "STAFF", label: "Staff-created" }], width: "w-44" },
          { key: "academicYear", label: "Academic year", all: "All academic years", options: options.academicYears.map((y) => ({ value: y, label: y })), width: "w-44" },
          { key: "departmentId", label: "Department", all: "All departments", options: options.departments.map((d) => ({ value: d.id, label: d.name })), width: "w-52" },
          { key: "admissionYear", label: "Batch", all: "All batches", options: options.batches.map((b) => ({ value: String(b), label: `Batch ${b}` })), width: "w-36" },
        ]}
      />
      {list.total === 0 ? (
        <EmptyState icon={Trophy} title="No achievement records" description={filtered ? "No records match these filters." : "Submitted and recorded achievements appear here."} />
      ) : (
        <div className="rounded-lg border bg-card">
          <AchievementTable items={list.items} />
          <Pager page={list.page} pageCount={list.pageCount} total={list.total} pathname="/events/achievements" params={raw} />
        </div>
      )}
    </>
  );
}
