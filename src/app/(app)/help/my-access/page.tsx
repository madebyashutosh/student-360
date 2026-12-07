import type { Metadata } from "next";
import { ArticlePage } from "@/components/help/article-page";
import { MyAccessView } from "@/components/help/my-access-view";
import { getMyAccess, requireHelpArticle } from "@/modules/help";

export const metadata: Metadata = { title: "My access · Student 360" };

export default async function MyAccessPage() {
  const { actor, ctx, article } = await requireHelpArticle("page:my-access");
  const data = await getMyAccess(actor);
  return (
    <ArticlePage article={article} viewer={ctx.viewer} related={["static:how-access-works", "static:faq"]}>
      <MyAccessView data={data} />
    </ArticlePage>
  );
}
