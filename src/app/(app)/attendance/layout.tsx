import { AttendanceNav, type AttendanceNavLink } from "@/components/attendance/attendance-nav";
import { canAccessModule, requireModulePage } from "@/modules/access";
import { isTeacherOnly } from "@/modules/attendance";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function AttendanceLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("attendance", "VIEW");
  const staff = actor.roles.some((r) => r !== "STUDENT");
  const [create, manage, exportable] = await Promise.all([
    canAccessModule(actor, "attendance", "CREATE"),
    canAccessModule(actor, "attendance", "MANAGE"),
    canAccessModule(actor, "attendance", "EXPORT"),
  ]);
  const teacherLinks: AttendanceNavLink[] = [
    { href: "/attendance", label: "Calendar", exact: true },
    { href: "/attendance/my-sections", label: "My sections" },
    { href: "/attendance/history", label: "History" },
    { href: "/attendance/analytics", label: "Analytics" },
  ];
  const links: AttendanceNavLink[] = isTeacherOnly(actor) ? teacherLinks : [
    { href: "/attendance", label: "Dashboard", exact: true },
    ...(create ? [{ href: "/attendance/mark", label: "Mark attendance" }, { href: "/attendance/import", label: "Bulk import" }] : []),
    { href: "/attendance/analytics", label: "Analytics" },
    { href: "/attendance/eligibility", label: "Eligibility" },
    { href: "/attendance/reports", label: exportable ? "Reports & export" : "Reports" },
    ...(manage ? [{ href: "/attendance/settings", label: "Thresholds" }] : []),
  ];
  return (
    <div className="space-y-4">
      {staff && <AttendanceNav links={links} />}
      {children}
    </div>
  );
}
