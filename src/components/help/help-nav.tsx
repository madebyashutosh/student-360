"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface NavGroup {
  title: string;
  items: { href: string; title: string }[];
}

function NavList({ groups, onNavigate }: { groups: NavGroup[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Documentation" className="space-y-4">
      {groups.map((group) => (
        <div key={group.title} className="space-y-1">
          <p className="px-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{group.title}</p>
          <ul>
            {group.items.map((item) => {
              const active = pathname === item.href;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "block truncate rounded-md border-l-2 border-transparent px-2 py-1 text-sm outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring",
                      active && "border-informational bg-informational/10 font-medium",
                    )}
                  >
                    {item.title}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

export function HelpSidebar({ groups }: { groups: NavGroup[] }) {
  return (
    <div className="sticky top-16 hidden max-h-[calc(100vh-5rem)] overflow-y-auto pr-2 lg:block">
      <NavList groups={groups} />
    </div>
  );
}

/** Below lg the documentation tree opens in a sheet instead of a sidebar. */
export function HelpMobileNav({ groups }: { groups: NavGroup[] }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm" className="lg:hidden">
          <Menu /> Browse docs
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="w-72 overflow-y-auto p-4">
        <SheetHeader className="p-0 pb-2">
          <SheetTitle>Documentation</SheetTitle>
          <SheetDescription className="sr-only">Browse Help Center articles</SheetDescription>
        </SheetHeader>
        <NavList groups={groups} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
