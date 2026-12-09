import type { Metadata } from "next";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { StructureManager } from "@/components/academics/structure-manager";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getAcademicFilterOptions, listGradingSchemes, listSubjects } from "@/modules/academics";

export const metadata: Metadata = { title: "Subjects & grading · Student 360" };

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
        title="Subjects & grading"
        description="Subjects per department and semester, subject allocation, and the grading rules used for SGPA and CGPA."
        breadcrumbs={[{ label: "Academic Records", href: "/academics" }, { label: "Subjects & grading" }]}
        actions={<HelpHint to="academicsSubjects" />}
      />
      <StructureManager
        subjects={subjects}
        schemes={schemes}
        structure={options.structure}
        can={{ subjects: create, allocate: create, configure: manage }}
      />
    </>
  );
}
