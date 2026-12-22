import { BookOpenCheck, Briefcase, CalendarCheck, Contact, Handshake, History, LayoutDashboard, Link2, Medal, Trophy, UserRound, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  engagement: Trophy,
  more: Link2,
  overview: LayoutDashboard,
  personal: UserRound,
  contacts: Contact,
  academics: BookOpenCheck,
  attendance: CalendarCheck,
  mentoring: Handshake,
  events: Trophy,
  placement: Briefcase,
  recognition: Medal,
  references: Link2,
  timeline: History,
};

/** Horizontal section navigation. It scrolls on narrow screens and fades at the edge to show there is more. */
const SHORT: Record<string, string> = { personal: "Personal & Family", mentoring: "Mentoring", engagement: "Engagement", placement: "Career" };

export function ProfileNav({ studentId, tabs, active }: { studentId: string; tabs: { id: string; label: string }[]; active: string }) {
  return (
    <nav aria-label="Student profile sections" className="-mx-1 [mask-image:linear-gradient(to_right,black_calc(100%-2rem),transparent)] md:[mask-image:none]">
      <ul className="flex gap-1 overflow-x-auto px-1 pb-px [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map((t) => {
          const Icon = ICONS[t.id] ?? LayoutDashboard;
          const on = active === t.id;
          return (
            <li key={t.id} className="shrink-0">
              <Link
                href={`/students/${studentId}?tab=${t.id}`}
                aria-current={on ? "page" : undefined}
                title={t.label}
                className={cn(
                  "group relative flex items-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                  on ? "bg-informational/10 text-foreground" : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                )}
              >
                <Icon className={cn("size-4 transition-colors", on ? "text-informational" : "text-muted-foreground group-hover:text-foreground")} aria-hidden />
                {SHORT[t.id] ?? t.label}
                {on && <span aria-hidden className="absolute inset-x-3 -bottom-px h-0.5 rounded-sm bg-informational" />}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
