import type { Metadata } from "next";
import { ArticlePage } from "@/components/help/article-page";
import { PermissionComparison } from "@/components/help/permission-comparison";
import { getRoleComparison, requireHelpArticle } from "@/modules/help";

export const metadata: Metadata = { title: "Roles & permissions · Student 360" };

export default async function RolesPermissionsPage() {
  // Guard first (module-management VIEW); the service re-authorizes before reading permission records.
  const { actor, ctx, article } = await requireHelpArticle("page:roles-permissions");
  const { roles, modules } = await getRoleComparison(actor);
  return (
    <ArticlePage article={article} viewer={ctx.viewer} related={["module:module-management", "static:how-access-works"]}>
      <PermissionComparison roles={roles} modules={modules} />
    </ArticlePage>
  );
}
