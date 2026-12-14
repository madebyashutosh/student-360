"use client";

import { CircleHelp, Palette } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ModuleIcon } from "@/components/shared/module-icon";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import { CATEGORY_LABELS, CATEGORY_ORDER, type NavModule } from "@/modules/access/shared";

/** Navigation arrives pre-filtered from the server (enabled + permitted); this only renders it. */
export function AppSidebar({ nav }: { nav: NavModule[] }) {
  const pathname = usePathname();
  const workspace = nav.filter((n) => n.key === "dashboard");
  const groups = CATEGORY_ORDER.map((category) => ({
    label: CATEGORY_LABELS[category],
    items: nav.filter((n) => n.category === category && n.key !== "dashboard"),
  })).filter((g) => g.items.length > 0);

  // Nested routes (e.g. the calendar under Lecture Planning) activate only their own entry: longest match wins.
  const activeKey = nav
    .filter((n) => pathname === n.route || pathname.startsWith(`${n.route}/`))
    .sort((a, b) => b.route.length - a.route.length)[0]?.key;

  const sections = [
    ...(workspace.length ? [{ label: "Workspace", items: workspace }] : []),
    ...groups,
  ];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="h-12 justify-center border-b">
        <Link href="/" className="flex items-center gap-2 px-2 font-semibold">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-sm bg-primary text-xs text-primary-foreground">
            S
          </span>
          <span className="truncate group-data-[collapsible=icon]:hidden">Student 360</span>
        </Link>
      </SidebarHeader>
      <SidebarContent>
        {sections.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.key}>
                    <SidebarMenuButton
                      asChild
                      tooltip={item.name}
                      isActive={item.key === activeKey}
                    >
                      <Link href={item.route}>
                        <ModuleIcon name={item.icon} />
                        <span>{item.name}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
        <SidebarGroup>
          <SidebarGroupLabel>Reference</SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Help & documentation" isActive={pathname === "/help" || pathname.startsWith("/help/")}>
                  <Link href="/help">
                    <CircleHelp />
                    <span>Help &amp; documentation</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Design system" isActive={pathname === "/design-system"}>
                  <Link href="/design-system">
                    <Palette />
                    <span>Design system</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
