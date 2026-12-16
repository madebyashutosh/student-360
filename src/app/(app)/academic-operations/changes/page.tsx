import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { History } from "lucide-react";
import { ChangesTable } from "@/components/academic-operations/progress-tables";
import { EmptyState } from "@/components/shared/empty-state";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { listHistory } from "@/modules/academic-operations";
import { Section } from "@/components/academic-operations/ops-ui";

export const metadata: Metadata = { title: "Change history · Lecture Planning · Student 360" };

export default async function ChangesPage() {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const changes = await listHistory(actor, {}, 200);
  return (
    <>
      <PageHeader
        title="Change history"
        description="Lecture changes and schedule events such as timetable generation and publication, calendar and plan changes, with who made them, what changed and why."
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Change history" }]}
        actions={<HelpHint to="aoChanges" />}
      />
      {changes.length === 0 ? (
        <EmptyState icon={History} title="No changes recorded" description="Schedule changes show up here as soon as they are made." />
      ) : (
        <Section title={`Latest ${changes.length} change(s)`}>
          <div className="overflow-x-auto"><ChangesTable changes={changes} /></div>
        </Section>
      )}
      <HelpReferences actor={actor} to={["aoChanges", "aoSchedule", "aoOverview"]} />
    </>
  );
}
