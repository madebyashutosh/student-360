import type { Metadata } from "next";
import { ConductCategoryManager } from "@/components/conduct/category-manager";
import { PageHeader } from "@/components/shared/page-header";
import { listConductCategories } from "@/modules/conduct";
import { requireConfigurePage } from "../guards";

export const metadata: Metadata = { title: "Incident categories · Student 360" };

export default async function ConductSettingsPage() {
  const { actor } = await requireConfigurePage();
  return (
    <>
      <PageHeader
        title="Incident categories"
        description="Categories describe what was reported on an incident report. They are institutional configuration."
        breadcrumbs={[{ label: "Conduct Records", href: "/conduct/cases" }, { label: "Incident categories" }]}
      />
      <ConductCategoryManager categories={await listConductCategories(actor)} />
    </>
  );
}
