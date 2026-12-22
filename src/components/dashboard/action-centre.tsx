import Link from "next/link";
import { ArrowRight, CircleCheck } from "lucide-react";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { ActionItem } from "@/modules/dashboard/shared";
import { shortDate } from "@/modules/dashboard/util";

function Due({ item }: { item: ActionItem }) {
  if (item.overdue) return <StatusBadge status="error">Overdue{item.due ? ` · ${shortDate(item.due)}` : ""}</StatusBadge>;
  if (item.due) return <StatusBadge status={item.priority === 1 ? "warning" : "pending"}>Due {shortDate(item.due)}</StatusBadge>;
  return null;
}

/** Pending work for the signed-in role, most urgent first. Each row opens the workflow that clears it. */
export function ActionCentre({ items }: { items: ActionItem[] }) {
  const urgent = items.filter((i) => i.overdue || i.priority === 1).length;
  return (
    <Card aria-labelledby="action-centre-title">
      <CardHeader>
        <CardTitle id="action-centre-title">Action centre</CardTitle>
        <CardDescription>
          {items.length === 0 ? "Nothing is waiting for you." : urgent ? `${urgent} urgent · ${items.length} in total` : `${items.length} item${items.length === 1 ? "" : "s"} waiting`}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {items.length === 0 ? (
          <div className="flex items-center gap-3 px-4 py-8 text-sm text-muted-foreground">
            <CircleCheck className="size-5 text-success" aria-hidden />
            <div>
              <p className="font-medium text-foreground">You are all caught up</p>
              <p>New pending work will appear here as it arrives.</p>
            </div>
          </div>
        ) : (
          <ul className="divide-y">
            {items.map((item) => (
              <li key={item.key}>
                <Link
                  href={item.href}
                  className="group flex items-center gap-3 px-4 py-2.5 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                >
                  <span
                    className={
                      "flex h-6 min-w-8 shrink-0 items-center justify-center rounded-md px-1.5 text-xs font-semibold tabular-nums " +
                      (item.overdue ? "bg-destructive/15 text-destructive" : item.priority === 1 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground")
                    }
                  >
                    {item.count}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
                  </span>
                  <span className="hidden shrink-0 sm:block">
                    <Due item={item} />
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-informational">
                    <span className="hidden md:inline">{item.cta}</span>
                    <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
