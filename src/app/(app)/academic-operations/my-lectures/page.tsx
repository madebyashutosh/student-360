import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { CalendarCheck } from "lucide-react";
import { MyLecturesManager } from "@/components/academic-operations/my-lectures-manager";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { filterSchema, listLectures, todayIso } from "@/modules/academic-operations";
import { addDays } from "@/modules/academic-operations/engine";
import { getCaps } from "../caps";

export const metadata: Metadata = { title: "My lectures · Academic Operations · Student 360" };

export default async function MyLecturesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const header = <PageHeader title="My lectures" description="Lectures assigned to you. Record what was taught, mark lectures not conducted or report a problem." breadcrumbs={[{ label: "Academic Operations", href: "/academic-operations" }, { label: "My lectures" }]} actions={<HelpHint to="aoMyLectures" />} />;

  if (!caps.staff || !caps.complete) {
    return (
      <>
        {header}
        <EmptyState icon={CalendarCheck} title="Not available" description="Only faculty can record their own lectures." />
      </>
    );
  }

  const filter = filterSchema.parse(await searchParams);
  const today = todayIso();
  const lectures = await listLectures(actor, { ...filter, faculty: actor.userId, from: filter.from ?? addDays(today, -30), to: filter.to ?? addDays(today, 14) });
  const sorted = [...lectures].sort((a, b) => b.date.localeCompare(a.date) || a.startMinutes - b.startMinutes);

  return (
    <>
      {header}
      <MyLecturesManager lectures={sorted} today={today} />
      <HelpReferences actor={actor} to={["aoMyLectures", "aoOverview", "aoProgress"]} />
    </>
  );
}
