import type { Metadata } from "next";
import { CatalogManager } from "@/components/recognition/catalog-manager";
import { PageHeader } from "@/components/shared/page-header";
import { listCategories } from "@/modules/recognition";
import { requireConfigurePage } from "../guards";

export const metadata: Metadata = { title: "Badges and categories · Student 360" };

export default async function RecognitionSettingsPage() {
  const { actor } = await requireConfigurePage();
  return (
    <>
      <PageHeader
        title="Badges and categories"
        description="Recognition categories and badges are institutional configuration. Add, rename or deactivate them here."
        breadcrumbs={[{ label: "Recognition", href: "/recognition" }, { label: "Badges & categories" }]}
      />
      <CatalogManager categories={await listCategories(actor)} />
    </>
  );
}
