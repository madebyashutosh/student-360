import type { Metadata } from "next";
import { ModuleRegistry } from "@/components/admin/modules/module-registry";
import { PermissionMatrixView } from "@/components/admin/modules/permission-matrix";
import { HelpHint } from "@/components/shared/help-hint";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { canAccessModule, getPermissionMatrix, requireModulePage } from "@/modules/access";

export const metadata: Metadata = { title: "Modules & Permissions · Student 360" };

export default async function ModulesPage() {
  const actor = await requireModulePage("module-management", "VIEW");
  const [matrix, canManage] = await Promise.all([
    getPermissionMatrix(actor),
    canAccessModule(actor, "module-management", "MANAGE"),
  ]);
  return (
    <>
      <PageHeader
        title="Modules & Permissions"
        description="Configure which modules exist and which roles can use them."
        breadcrumbs={[{ label: "Administration" }, { label: "Modules & Permissions" }]}
        actions={<HelpHint to="modulesPermissions" />}
      />
      <Tabs defaultValue="matrix">
        <TabsList>
          <TabsTrigger value="matrix">Permission matrix</TabsTrigger>
          <TabsTrigger value="registry">Module registry</TabsTrigger>
        </TabsList>
        <TabsContent value="matrix" className="pt-4">
          <PermissionMatrixView matrix={matrix} canManage={canManage} />
        </TabsContent>
        <TabsContent value="registry" className="pt-4">
          <ModuleRegistry modules={matrix.modules} canManage={canManage} />
        </TabsContent>
      </Tabs>
    </>
  );
}
