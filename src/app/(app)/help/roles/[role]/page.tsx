import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/help/article-page";
import { RoleGuideView, roleGuideToc } from "@/components/help/guides";
import { ROLE_META } from "@/modules/access/shared";
import { ROLE_GUIDES, getRoleAccessTable, requireHelpArticle, roleFromSlug } from "@/modules/help";

export const metadata: Metadata = { title: "Role guide · Student 360" };

export default async function RoleGuidePage({ params }: { params: Promise<{ role: string }> }) {
  const { role: slug } = await params;
  const role = roleFromSlug(slug);
  if (!role) notFound();
  const { actor, ctx, article } = await requireHelpArticle(`role:${role}`);
  const access = await getRoleAccessTable(actor, role);

  return (
    <ArticlePage
      article={article}
      viewer={ctx.viewer}
      title={`${ROLE_META[role].label} guide`}
      toc={roleGuideToc()}
      related={["page:my-access", "static:how-access-works", ...(role === "ADMINISTRATOR" ? ["page:roles-permissions", "module:user-management"] : [])]}
    >
      <RoleGuideView role={role} content={ROLE_GUIDES[role]} access={access} />
    </ArticlePage>
  );
}
