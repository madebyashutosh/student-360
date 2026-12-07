import { notFound } from "next/navigation";
import { denyAccess, requirePageActor } from "@/modules/access";
import { findArticle, isVisible } from "./catalog";
import { getHelpContext } from "./service";

/** Page guard for one article: authenticated, article exists, and the viewer's live access admits it. */
export async function requireHelpArticle(id: string) {
  const actor = await requirePageActor();
  const article = findArticle(id);
  if (!article) notFound();
  const ctx = await getHelpContext(actor);
  if (!isVisible(article.rule, ctx.viewer)) return denyAccess();
  return { actor, ctx, article };
}
