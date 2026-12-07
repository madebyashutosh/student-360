import { HelpLinkProvider } from "@/components/help/copy-link";
import { HelpMobileNav, HelpSidebar, type NavGroup } from "@/components/help/help-nav";
import { HelpSearchButton, HelpSearchProvider } from "@/components/help/help-search";
import { getAppOrigin } from "@/lib/app-url";
import { requirePageActor } from "@/modules/access";
import { buildSearchIndex, CATEGORIES, getHelpContext } from "@/modules/help";

/** Documentation frame. Navigation and search are built from what this user may read. */
export default async function HelpLayout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageActor();
  const { viewer, articles } = await getHelpContext(actor);
  const groups: NavGroup[] = CATEGORIES.map((category) => ({
    title: category.title,
    items: articles.filter((a) => a.category === category.id).map((a) => ({ href: a.href, title: a.title })),
  })).filter((g) => g.items.length > 0);

  return (
    <HelpLinkProvider origin={getAppOrigin()}>
      <HelpSearchProvider entries={buildSearchIndex(viewer)}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <HelpMobileNav groups={groups} />
          <div className="ml-auto w-full sm:w-auto">
            <HelpSearchButton variant="compact" />
          </div>
        </div>
        <div className="grid gap-8 lg:grid-cols-[14rem_minmax(0,1fr)]">
          <aside>
            <HelpSidebar groups={groups} />
          </aside>
          <div className="min-w-0 space-y-6">{children}</div>
        </div>
      </HelpSearchProvider>
    </HelpLinkProvider>
  );
}
