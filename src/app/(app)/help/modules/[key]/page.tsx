import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/help/article-page";
import { ModuleGuideView, moduleGuideToc } from "@/components/help/guides";
import { MODULE_BY_KEY } from "@/modules/access/registry";
import { MODULE_GUIDES, getModuleLiveInfo, requireHelpArticle } from "@/modules/help";

export const metadata: Metadata = { title: "Module guide · Student 360" };

export default async function ModuleGuidePage({ params }: { params: Promise<{ key: string }> }) {
  const { key } = await params;
  const content = MODULE_GUIDES[key];
  if (!content || !MODULE_BY_KEY.has(key)) notFound();
  const { actor, ctx, article } = await requireHelpArticle(`module:${key}`);
  const live = await getModuleLiveInfo(actor, key);

  return (
    <ArticlePage
      article={article}
      viewer={ctx.viewer}
      toc={moduleGuideToc(content, live.access.implemented)}
      related={content.related}
    >
      <ModuleGuideView moduleKey={key} content={content} live={live} />
    </ArticlePage>
  );
}
