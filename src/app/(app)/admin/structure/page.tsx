import type { Metadata } from "next";
import { StructureManager } from "@/components/admin/structure/structure-manager";
import { PageHeader } from "@/components/shared/page-header";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { getStructureTree } from "@/modules/institution";

export const metadata: Metadata = { title: "Institutional Structure · Student 360" };

export default async function StructurePage() {
  const actor = await requireModulePage("institution-structure", "VIEW");
  const [tree, create, edit, manage] = await Promise.all([
    getStructureTree(actor),
    canAccessModule(actor, "institution-structure", "CREATE"),
    canAccessModule(actor, "institution-structure", "EDIT"),
    canAccessModule(actor, "institution-structure", "MANAGE"),
  ]);
  return (
    <>
      <PageHeader
        title="Institutional Structure"
        description="Configure schools, departments, batches, divisions and semesters. Every dropdown in Student 360 reads from here."
        breadcrumbs={[{ label: "Administration" }, { label: "Institutional Structure" }]}
      />
      <StructureManager tree={tree} can={{ create, edit, manage }} />
    </>
  );
}
