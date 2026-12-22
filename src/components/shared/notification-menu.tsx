"use client";

import { Bell, CircleCheck } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { ActionItem } from "@/modules/dashboard/shared";

type State = { status: "idle" | "loading" } | { status: "ready"; items: ActionItem[] } | { status: "error" };

/** The bell mirrors the dashboard's Action Centre: same items, same order, loaded when the page is idle. */
export function NotificationMenu() {
  const [state, setState] = useState<State>({ status: "idle" });

  const load = useCallback(async () => {
    setState((s) => (s.status === "ready" ? s : { status: "loading" }));
    try {
      const res = await fetch("/api/v1/dashboard/notifications");
      if (!res.ok) throw new Error(String(res.status));
      const body = (await res.json()) as { data: { items: ActionItem[] } };
      setState({ status: "ready", items: body.data.items });
    } catch {
      setState({ status: "error" });
    }
  }, []);

  useEffect(() => {
    const id = window.setTimeout(load, 1500);
    return () => window.clearTimeout(id);
  }, [load]);

  const items = state.status === "ready" ? state.items : [];
  const urgent = items.filter((i) => i.overdue || i.priority === 1).length;

  return (
    <DropdownMenu onOpenChange={(open) => open && load()}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={items.length ? `Notifications, ${items.length} pending` : "Notifications"}>
          <Bell />
          {items.length > 0 && (
            <span className={`absolute top-0.5 right-0.5 flex h-4 min-w-4 items-center justify-center rounded-md px-1 text-[10px] leading-none font-semibold ${urgent ? "bg-destructive text-white" : "bg-primary text-primary-foreground"}`}>
              {items.length > 9 ? "9+" : items.length}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <DropdownMenuLabel className="flex items-center justify-between px-3 py-2 text-sm">
          Pending work
          {urgent > 0 && <StatusBadge status="error">{urgent} urgent</StatusBadge>}
        </DropdownMenuLabel>
        <DropdownMenuSeparator className="my-0" />
        {state.status === "loading" && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Loading…</p>}
        {state.status === "error" && <p className="px-3 py-6 text-center text-sm text-muted-foreground">Could not load pending work.</p>}
        {state.status === "ready" && items.length === 0 && (
          <p className="flex items-center justify-center gap-2 px-3 py-6 text-sm text-muted-foreground">
            <CircleCheck className="size-4 text-success" aria-hidden /> You are all caught up
          </p>
        )}
        {items.length > 0 && (
          <ul className="max-h-80 divide-y overflow-y-auto">
            {items.slice(0, 8).map((i) => (
              <li key={i.key}>
                <Link href={i.href} className="flex items-start gap-2 px-3 py-2 text-sm outline-none hover:bg-muted focus-visible:bg-muted">
                  <span className={`mt-0.5 flex h-5 min-w-6 items-center justify-center rounded-md px-1 text-xs font-semibold ${i.overdue ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground"}`}>{i.count}</span>
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{i.title}</span>
                    {i.detail && <span className="block truncate text-xs text-muted-foreground">{i.detail}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
