import { createElement } from "react";
import {
  Award,
  BadgeCheck,
  BarChart3,
  BookOpenCheck,
  Briefcase,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Library,
  Network,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  UserCog,
  Users,
  Blocks,
  type LucideIcon,
} from "lucide-react";

const ICONS: Record<string, LucideIcon> = {
  Award,
  BadgeCheck,
  BarChart3,
  BookOpenCheck,
  Briefcase,
  CalendarCheck,
  CalendarRange,
  ClipboardList,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  Library,
  Network,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  UserCog,
  Users,
};

/** Module icons are stored by name in the registry; unknown names fall back to a neutral icon. */
export function moduleIcon(name: string): LucideIcon {
  return ICONS[name] ?? Blocks;
}

export function ModuleIcon({ name, className }: { name: string; className?: string }) {
  return createElement(moduleIcon(name), { "aria-hidden": true, className });
}
