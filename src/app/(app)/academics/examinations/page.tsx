import type { Metadata } from "next";
import { ExaminationManager } from "@/components/academics/examination-manager";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getAcademicFilterOptions, listExaminations, listGradingSchemes } from "@/modules/academics";

export const metadata: Metadata = { title: "Examinations · Student 360" };

export default async function ExaminationsPage() {
  const actor = await requireModulePage("academics", "VIEW");
  const [examinations, schemes, options, create, publish, withdraw] = await Promise.all([
    listExaminations(actor),
    listGradingSchemes(actor),
    getAcademicFilterOptions(actor),
    canAccessModule(actor, "academics", "CREATE"),
    canAccessModule(actor, "academics", "APPROVE"),
    canAccessModule(actor, "academics", "MANAGE"),
  ]);
  return (
    <>
      <PageHeader
        title="Examinations & publishing"
        description="Create examinations, review uploaded marks and publish results to students."
        breadcrumbs={[{ label: "Academic Records", href: "/academics" }, { label: "Examinations" }]}
        actions={<HelpHint to="academicsExaminations" />}
      />
      <ExaminationManager
        examinations={examinations}
        schemes={schemes}
        structure={options.structure}
        can={{ create, publish, withdraw }}
      />
    </>
  );
}
