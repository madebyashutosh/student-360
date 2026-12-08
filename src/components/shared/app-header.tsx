import Link from "next/link";
import { LogIn } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { ThemeSwitcher } from "@/components/shared/theme-switcher";
import { UserMenu } from "@/components/shared/user-menu";

export type ShellUser = { name?: string | null; email: string; image?: string | null };

export function AppHeader({ user }: { user: ShellUser | null }) {
  return (
    <header className="sticky top-0 z-30 flex h-12 shrink-0 items-center gap-2 border-b bg-header px-3">
      <SidebarTrigger />
      <Separator orientation="vertical" className="h-4" />
      <span className="text-sm font-medium">Student 360</span>
      <div className="ml-auto flex items-center gap-1">
        <ThemeSwitcher />
        {user ? (
          <UserMenu user={user} />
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
