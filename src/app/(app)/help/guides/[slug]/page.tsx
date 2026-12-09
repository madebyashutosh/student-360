import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/help/article-page";
import { BlockRenderer, headingsOf } from "@/components/help/blocks";
import { findGuide, guideId, requireHelpArticle } from "@/modules/help";

export const metadata: Metadata = { title: "Help · Student 360" };

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = findGuide(slug);
  if (!guide) notFound();
  const { ctx, article } = await requireHelpArticle(guideId(slug));
  return (
    <ArticlePage article={article} viewer={ctx.viewer} toc={headingsOf(guide.blocks)} related={guide.related}>
      <BlockRenderer blocks={guide.blocks} />
    </ArticlePage>
  );
}
