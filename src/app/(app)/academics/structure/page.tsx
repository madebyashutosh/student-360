import type { Metadata } from "next";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StructureManager } from "@/components/academics/structure-manager";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getAcademicFilterOptions, listGradingSchemes, listSubjects } from "@/modules/academics";

export const metadata: Metadata = { title: "Grading & allocations · Student 360" };

export default async function StructurePage() {
  const actor = await requireModulePage("academics", "VIEW");
  const [subjects, schemes, options, create, manage] = await Promise.all([
    listSubjects(actor),
    listGradingSchemes(actor),
    getAcademicFilterOptions(actor),
    canAccessModule(actor, "academics", "CREATE"),
    canAccessModule(actor, "academics", "MANAGE"),
  ]);
  return (
    <>
      <PageHeader
        title="Grading & allocations"
        description="Allocate subjects to students and configure the grading rules used for SGPA and CGPA. Subjects themselves are managed in Subject Management."
        breadcrumbs={[{ label: "Academic Records", href: "/academics" }, { label: "Grading & allocations" }]}
        actions={<HelpHint to="academicsSubjects" />}
      />
      <StructureManager
        subjects={subjects}
        schemes={schemes}
        structure={options.structure}
        // Subject create/edit lives in Subject Management; this page only allocates them.
        can={{ subjects: false, allocate: create, configure: manage }}
      />
    </>
  );
}
