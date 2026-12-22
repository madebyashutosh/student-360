import Link from "next/link";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { CommandMenu } from "@/components/shared/command-menu";
import { NotificationMenu } from "@/components/shared/notification-menu";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { UserMenu, type DemoTarget } from "@/components/shared/user-menu";
import type { NavModule } from "@/modules/access/shared";

export type ShellUser = { name?: string | null; email: string; image?: string | null };

export function AppHeader({ user, nav = [], demoTargets = [] }: { user: ShellUser | null; nav?: NavModule[]; demoTargets?: DemoTarget[] }) {
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-header px-3">
      <SidebarTrigger />
      <Separator orientation="vertical" className="h-4" />
      <span className="text-sm font-medium">Student 360</span>
      <div className="ml-auto flex items-center gap-1">
        {user && <CommandMenu nav={nav} />}
        {user && <NotificationMenu />}
        <ThemeSwitcher />
        {user ? (
          <UserMenu user={user} demoTargets={demoTargets} />
        ) : (
          <Button asChild variant="outline" size="sm">
            <Link href="/sign-in">
              <LogIn /> Sign in
            </Link>
          </Button>
        )}
      </div>
    </header>
  );
}
