import type { Metadata } from "next";
import { GuideLink } from "@/components/help/guides";
import { PageHeader } from "@/components/shared/page-header";
import { requirePageActor } from "@/modules/access";
import { getHelpContext } from "@/modules/help";

export const metadata: Metadata = { title: "Role guides · Student 360" };

export default async function RoleGuidesIndex() {
  const ctx = await getHelpContext(await requirePageActor());
  const guides = ctx.articles.filter((a) => a.id.startsWith("role:"));
  return (
    <div className="space-y-6">
      <PageHeader title="Role-based guides" description="Responsibilities, available modules and workflows for each role you may view." breadcrumbs={[{ label: "Help", href: "/help" }, { label: "Role-based guides" }]} />
      {guides.length === 0 ? (
        <p className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">No role guides are available for your account.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {guides.map((g) => <GuideLink key={g.id} href={g.href} title={g.title} description={g.description} />)}
        </div>
      )}
    </div>
  );
}
