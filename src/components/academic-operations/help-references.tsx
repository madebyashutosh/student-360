import { BookOpen } from "lucide-react";
import Link from "next/link";
import type { Actor } from "@/lib/permissions/types";
import { getHelpContext, HELP_LINKS, type HelpLinkKey } from "@/modules/help";

/**
 * Compact "References" area linking to Help Center guides. Only guides the viewer may open are shown,
 * using the Help Center's own visibility rules; nothing is rendered when none qualify.
 */
export async function HelpReferences({ actor, to }: { actor: Actor; to: HelpLinkKey[] }) {
  const { articles } = await getHelpContext(actor);
  const items = to.flatMap((key) => {
    const link = HELP_LINKS[key];
    const path = link.href.split("#")[0];
    const article = articles.find((a) => a.href === path);
    return article ? [{ key, href: link.href, label: link.label, description: article.description }] : [];
  });
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="ao-references" className="rounded-lg border bg-card">
      <h2 id="ao-references" className="flex items-center gap-2 border-b px-4 py-2 text-sm font-semibold">
        <BookOpen className="size-4 text-muted-foreground" aria-hidden /> References
      </h2>
      <ul className="grid gap-x-6 gap-y-1 p-3 text-sm md:grid-cols-2">
        {items.map((item) => (
          <li key={item.key} className="min-w-0">
            <Link href={item.href} className="rounded-md font-medium text-informational outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              {item.label}
            </Link>
            <span className="block truncate text-xs text-muted-foreground" title={item.description}>{item.description}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
