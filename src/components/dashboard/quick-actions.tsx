import Link from "next/link";
import { DASHBOARD_ICONS } from "@/components/dashboard/icons";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { QuickAction } from "@/modules/dashboard/shared";

export function QuickActions({ actions }: { actions: QuickAction[] }) {
  if (!actions.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Quick actions</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y">
          {actions.map((a) => {
            const Icon = DASHBOARD_ICONS[a.icon];
            return (
              <li key={a.key}>
                <Link
                  href={a.href}
                  className="flex items-center gap-3 px-4 py-2 text-sm outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  {a.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}
