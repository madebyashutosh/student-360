import type { DemoTarget } from "@/components/shared/user-menu";
import { AppHeader, type ShellUser } from "@/components/shared/app-header";
import { AppSidebar } from "@/components/shared/app-sidebar";
import type { NavModule } from "@/modules/access/shared";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";

/** Authenticated application frame: sidebar + header + content area. */
export function AppShell({
  user,
  nav = [],
  demoTargets = [],
  children,
}: {
  user: ShellUser | null;
  nav?: NavModule[];
  demoTargets?: DemoTarget[];
  children: React.ReactNode;
}) {
  return (
    <SidebarProvider>
      <AppSidebar nav={nav} />
      <SidebarInset className="min-w-0">
        <AppHeader user={user} nav={nav} demoTargets={demoTargets} />
        <main className="mx-auto w-full min-w-0 max-w-7xl flex-1 space-y-6 p-4 md:p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
