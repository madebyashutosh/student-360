import type { Metadata } from "next";
import { HelpReferences } from "@/components/academic-operations/help-references";
import { SectionTeachingPanel } from "@/components/academic-operations/section-teaching-panel";
import { PlanDetailView } from "@/components/academic-operations/plan-detail";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { requireModulePage } from "@/modules/access";
import { getFilterOptions, getPlan, getSectionTeaching, listHistory } from "@/modules/academic-operations";
import { ChangesTable } from "@/components/academic-operations/progress-tables";
import { Section } from "@/components/academic-operations/ops-ui";
import { getCaps } from "../../caps";

export const metadata: Metadata = { title: "Lecture plan · Lecture Planning · Student 360" };

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const [plan, options, changes, teaching] = await Promise.all([getPlan(actor, id), getFilterOptions(actor), listHistory(actor, { planIds: [id] }, 20), getSectionTeaching(actor, id)]);

  return (
    <>
      <PageHeader
        title={`${plan.subjectCode} · ${plan.subjectName}`}
        description={`${plan.programLabel} Section ${plan.sectionName} · ${plan.academicYear} · Semester ${plan.semester}`}
        breadcrumbs={[{ label: "Lecture Planning", href: "/academic-operations" }, { label: "Lecture plans", href: "/academic-operations/plans" }, { label: plan.subjectCode }]}
        actions={<HelpHint to="aoPlanEdits" />}
      />
      <PlanDetailView initial={plan} faculty={options.faculty} rooms={options.rooms} canManage={caps.manage} structured={teaching.structured} />
      <SectionTeachingPanel view={teaching} canManage={caps.manage} />
      {changes.length > 0 && (
        <Section title="Recent changes to this plan">
          <div className="overflow-x-auto"><ChangesTable changes={changes} /></div>
        </Section>
      )}
      <HelpReferences actor={actor} to={["aoPlans", "aoPlanEdits", "aoTimetable", "aoChanges", "aoProgress"]} />
    </>
  );
}
