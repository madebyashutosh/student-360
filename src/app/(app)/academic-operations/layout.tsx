import { OpsNav, type OpsNavLink } from "@/components/academic-operations/ops-nav";
import { requireModulePage } from "@/modules/access";
import { getCaps } from "./caps";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function AcademicOperationsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const base = "/academic-operations";
  const links: OpsNavLink[] = [
    ...(caps.staff ? [{ href: base, label: "Overview", exact: true }, { href: `${base}/plans`, label: "Section plans" }] : []),
    { href: `${base}/timetable`, label: "Timetable" },
    ...(caps.faculty || (caps.staff && caps.complete && !caps.manage) ? [{ href: `${base}/my-lectures`, label: "My lectures" }] : []),
    ...(caps.manage ? [{ href: `${base}/schedule`, label: "Schedule management" }, { href: `${base}/extra-classes`, label: "Extra classes" }] : []),
    { href: `${base}/progress`, label: "Progress" },
    { href: `${base}/teaching`, label: "Syllabus progress" },
    { href: "/subjects?tab=plans", label: "Plan versions" },
    ...(caps.staff ? [{ href: `${base}/alerts`, label: "Alerts" }, { href: `${base}/changes`, label: "Change history" }] : []),
  ];
  return (
    <div className="space-y-4">
      {links.length > 1 && <OpsNav links={links} />}
      {children}
    </div>
  );
}
