import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { ModuleIcon } from "@/components/shared/module-icon";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRoleDashboard } from "@/modules/access";
import { getNavigation } from "@/modules/access";
import { ROLE_META, type Role } from "@/modules/access/shared";

/**
 * Landing page for a role. It lists only the modules the user may open; the data
 * screens themselves arrive with their own modules and enforce scope in their services.
 */
export async function RoleDashboard({ role }: { role: Role }) {
  const actor = await requireRoleDashboard(role);
  const nav = (await getNavigation(actor)).filter((m) => m.key !== "dashboard");
  const meta = ROLE_META[role];

  return (
    <>
      <PageHeader
        title={`${meta.label} dashboard`}
        description={`Welcome${actor.name ? `, ${actor.name}` : ""}. ${meta.description}`}
        breadcrumbs={[{ label: "Dashboard" }]}
      />
      <Card>
        <CardHeader className="border-b">
          <CardTitle>Your modules</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {nav.length === 0 ? (
            <p className="px-4 py-6 text-sm text-muted-foreground">
              No modules are available to your role yet. Contact an administrator.
            </p>
          ) : (
            <ul className="divide-y">
              {nav.map((m) => (
                <li key={m.key}>
                  <Link href={m.route} className="flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-muted/50">
                    <ModuleIcon name={m.icon} className="size-4 text-muted-foreground" />
                    {m.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}
