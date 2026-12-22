"use client";

import { LogOut, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { UserAvatar } from "@/components/shared/user-avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { signOut } from "@/lib/auth/client";

export interface DemoTarget {
  email: string;
  label: string;
  description: string;
}

export function UserMenu({
  user,
  demoTargets = [],
}: {
  user: { name?: string | null; email: string; image?: string | null };
  /** Development only; empty in production, so the submenu never renders there. */
  demoTargets?: DemoTarget[];
}) {
  const router = useRouter();
  const [switching, setSwitching] = useState(false);

  async function switchTo(target: DemoTarget) {
    if (switching) return;
    setSwitching(true);
    try {
      const res = await fetch("/api/v1/dev/switch-user", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: target.email }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
        toast.error(body?.error?.message ?? "Could not switch user");
        return;
      }
      // /auth/continue re-reads the new session and sends the user to their role's home page.
      router.replace("/auth/continue");
      router.refresh();
    } finally {
      setSwitching(false);
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Account menu">
          <UserAvatar name={user.name || user.email} image={user.image} className="size-6" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="font-normal">
          <p className="truncate text-sm font-medium">{user.name || "Signed in"}</p>
          <p className="truncate text-xs text-muted-foreground">{user.email}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {demoTargets.length > 0 && (
          <>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Users /> Switch demo user
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="w-72">
                <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Development only · signs in through the normal flow</DropdownMenuLabel>
                {demoTargets.map((t) => (
                  <DropdownMenuItem key={t.email} disabled={t.email === user.email || switching} onSelect={() => switchTo(t)}>
                    <span className="min-w-0">
                      <span className="block truncate">{t.label}</span>
                      <span className="block truncate text-xs text-muted-foreground">{t.description}</span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem
          onSelect={async () => {
            await signOut();
            router.push("/login");
          }}
        >
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
