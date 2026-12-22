import {
  AlertTriangle, Award, BarChart3, BookOpen, Briefcase, Building2, CalendarDays, ClipboardCheck, Eye, FileText, FileWarning,
  GraduationCap, Layers, ListChecks, MessageSquare, Plus, ShieldCheck, Target, Trophy, Upload, User, UserPlus, Users,
  type LucideIcon,
} from "lucide-react";
import type { IconKey } from "@/modules/dashboard/shared";

export const DASHBOARD_ICONS: Record<IconKey, LucideIcon> = {
  "user-plus": UserPlus,
  users: Users,
  building: Building2,
  upload: Upload,
  "shield-check": ShieldCheck,
  "bar-chart": BarChart3,
  "clipboard-check": ClipboardCheck,
  "book-open": BookOpen,
  layers: Layers,
  user: User,
  trophy: Trophy,
  "graduation-cap": GraduationCap,
  "file-text": FileText,
  calendar: CalendarDays,
  briefcase: Briefcase,
  alert: AlertTriangle,
  message: MessageSquare,
  "file-warning": FileWarning,
  target: Target,
  plus: Plus,
  "list-checks": ListChecks,
  eye: Eye,
  award: Award,
};
