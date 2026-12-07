import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArticlePage } from "@/components/help/article-page";
import { BlockRenderer, FaqList, GlossaryList, headingsOf } from "@/components/help/blocks";
import {
  ACCOUNT_SECURITY,
  FAQS,
  GETTING_STARTED,
  GLOSSARY,
  HOW_ACCESS_WORKS,
  STATIC_SLUGS,
  requireHelpArticle,
  type StaticSlug,
} from "@/modules/help";
import type { Block } from "@/modules/help/types";

const BLOCKS: Partial<Record<StaticSlug, Block[]>> = {
  "getting-started": GETTING_STARTED,
  "how-access-works": HOW_ACCESS_WORKS,
  "account-security": ACCOUNT_SECURITY,
};

const RELATED: Record<StaticSlug, string[]> = {
  "getting-started": ["page:my-access", "static:how-access-works", "static:faq"],
  "how-access-works": ["page:my-access", "page:roles-permissions", "static:glossary"],
  "account-security": ["static:faq", "static:getting-started"],
  faq: ["page:my-access", "static:account-security", "static:glossary"],
  glossary: ["static:how-access-works", "static:faq"],
};

const isStaticSlug = (slug: string): slug is StaticSlug => (STATIC_SLUGS as readonly string[]).includes(slug);

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  return { title: "Help · Student 360", ...(isStaticSlug(slug) ? {} : {}) };
}

export default async function StaticHelpPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isStaticSlug(slug)) notFound();
  const { ctx, article } = await requireHelpArticle(`static:${slug}`);
  const blocks = BLOCKS[slug];

  return (
    <ArticlePage article={article} viewer={ctx.viewer} toc={blocks ? headingsOf(blocks) : []} related={RELATED[slug]}>
      {blocks && <BlockRenderer blocks={blocks} />}
      {slug === "faq" && <FaqList items={FAQS} anchors />}
      {slug === "glossary" && <GlossaryList items={GLOSSARY} shareable />}
    </ArticlePage>
  );
}
