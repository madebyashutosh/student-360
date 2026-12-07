import { ArrowLeft, ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { CATEGORIES, findArticle, neighbours, visibleArticles, type HelpArticle, type Viewer } from "@/modules/help";

export interface TocItem {
  id: string;
  text: string;
}

/** Shared frame for every documentation article: header, content, table of contents, related and prev / next. */
export function ArticlePage({
  article,
  viewer,
  toc = [],
  related = [],
  children,
  title,
  description,
}: {
  article: HelpArticle;
  viewer: Viewer;
  toc?: TocItem[];
  related?: string[];
  children: React.ReactNode;
  title?: string;
  description?: string;
}) {
  const category = CATEGORIES.find((c) => c.id === article.category);
  const visible = new Set(visibleArticles(viewer).map((a) => a.id));
  const relatedArticles = related.filter((id) => visible.has(id) && id !== article.id).flatMap((id) => findArticle(id) ?? []);
  const { prev, next } = neighbours(article.id, viewer);

  return (
    <div className="space-y-6">
      <PageHeader
        title={title ?? article.title}
        description={description ?? article.description}
        breadcrumbs={[
          { label: "Help", href: "/help" },
          ...(category ? [{ label: category.title, href: category.href }] : []),
          { label: article.title },
        ]}
      />
      <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_12rem]">
        <article className="min-w-0 space-y-6">
          {children}
          {relatedArticles.length > 0 && (
            <section aria-labelledby="related-heading" className="space-y-2">
              <h2 id="related-heading" className="border-b pb-1.5 text-base font-semibold">
                Related guides
              </h2>
              <ul className="grid gap-2 sm:grid-cols-2">
                {relatedArticles.map((a) => (
                  <li key={a.id}>
                    <Link href={a.href} className="block rounded-lg border bg-card p-3 text-sm hover:bg-muted/40">
                      <span className="font-medium">{a.title}</span>
                      <span className="line-clamp-1 block text-xs text-muted-foreground">{a.description}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {(prev || next) && (
            <nav aria-label="Previous and next article" className="grid gap-2 border-t pt-4 sm:grid-cols-2">
              {prev ? (
                <Link href={prev.href} className="flex items-center gap-2 rounded-lg border p-3 text-sm hover:bg-muted/40">
                  <ArrowLeft aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0">
                    <span className="block text-xs text-muted-foreground">Previous</span>
                    <span className="block truncate font-medium">{prev.title}</span>
                  </span>
                </Link>
              ) : (
                <span />
              )}
              {next && (
                <Link href={next.href} className="flex items-center justify-end gap-2 rounded-lg border p-3 text-right text-sm hover:bg-muted/40">
                  <span className="min-w-0">
                    <span className="block text-xs text-muted-foreground">Next</span>
                    <span className="block truncate font-medium">{next.title}</span>
                  </span>
                  <ArrowRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                </Link>
              )}
            </nav>
          )}
        </article>
        {toc.length > 1 && (
          <aside className="hidden xl:block">
            <nav aria-label="On this page" className="sticky top-16 space-y-1.5 text-sm">
              <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">On this page</p>
              <ul className="space-y-1 border-l">
                {toc.map((t) => (
                  <li key={t.id}>
                    <a href={`#${t.id}`} className="-ml-px block border-l border-transparent pl-3 text-muted-foreground hover:border-foreground hover:text-foreground">
                      {t.text}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
          </aside>
        )}
      </div>
    </div>
  );
}
