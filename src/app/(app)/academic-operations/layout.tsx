import { OpsNav, type OpsNavLink } from "@/components/academic-operations/ops-nav";
import { requireModulePage } from "@/modules/access";
import { getCaps } from "./caps";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function AcademicOperationsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("academic-operations", "VIEW");
  const caps = await getCaps(actor);
  const base = "/academic-operations";
  const links: OpsNavLink[] = [
    ...(caps.staff && !caps.facultyOnly ? [{ href: base, label: "Overview", exact: true }] : []),
    ...(caps.staff ? [{ href: `${base}/plans`, label: "Section Plans" }] : []),
    { href: `${base}/timetable`, label: caps.facultyOnly ? "My Classes" : "Timetable" },
    ...(caps.staff ? [{ href: `${base}/progress`, label: "Progress" }, { href: `${base}/teaching`, label: "Syllabus Progress" }] : []),
    ...(caps.staff ? [{ href: `${base}/changes`, label: "Change History" }] : []),
  ];
  return (
    <div className="space-y-4">
      {links.length > 1 && <OpsNav links={links} />}
      {children}
    </div>
  );
}
