import type { Metadata } from "next";
import Link from "next/link";
import { GuideLink, ModuleStatusBadge } from "@/components/help/guides";
import { PageHeader } from "@/components/shared/page-header";
import { MODULE_BY_KEY } from "@/modules/access/registry";
import { requirePageActor } from "@/modules/access";
import { getHelpContext } from "@/modules/help";

export const metadata: Metadata = { title: "Module guides · Student 360" };

export default async function ModuleGuidesIndex() {
  const ctx = await getHelpContext(await requirePageActor());
  const guides = ctx.articles.filter((a) => a.id.startsWith("module:"));
  return (
    <div className="space-y-6">
      <PageHeader title="Module documentation" description="Guides for the modules you can access. Modules outside your access are not listed." breadcrumbs={[{ label: "Help", href: "/help" }, { label: "Module documentation" }]} />
      {guides.length === 0 ? (
        <p className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">
          No module guides are available for your current access. See <Link className="underline" href="/help/how-access-works">how access works</Link>.
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {guides.map((g) => {
            const key = g.id.slice("module:".length);
            return <GuideLink key={g.id} href={g.href} title={MODULE_BY_KEY.get(key)?.name ?? g.title} description={g.description} badge={<ModuleStatusBadge moduleKey={key} />} />;
          })}
        </div>
      )}
    </div>
  );
}
