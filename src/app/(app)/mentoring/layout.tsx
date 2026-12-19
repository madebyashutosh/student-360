import { MentoringNav, type MentoringNavLink } from "@/components/mentoring/mentoring-nav";
import { canAccessModule, denyAccess, requireModulePage } from "@/modules/access";
import { holdsPermission } from "@/modules/mentoring";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function MentoringLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("mentoring", "VIEW");
  const reads = holdsPermission(actor, "mentoring:read");
  const refers = holdsPermission(actor, "mentoring:refer");
  // Students and other roles without a mentoring grant have no pages here, whatever the module settings say.
  if (!reads && !refers) return denyAccess();
  const manage = (await canAccessModule(actor, "mentoring", "MANAGE")) && holdsPermission(actor, "mentoring:assign");
  const links: MentoringNavLink[] = reads
    ? [
        { href: "/mentoring", label: "Overview", exact: true },
        { href: "/mentoring/my-students", label: actor.roles.includes("MENTOR") ? "My Students" : "Students" },
        ...(manage || actor.roles.includes("HOD_DEAN") ? [{ href: "/mentoring/assignments", label: "Mentor Assignments" }] : []),
        { href: "/mentoring/records", label: "Mentoring Records" },
        { href: "/mentoring/interventions", label: "Support Interventions" },
        { href: "/mentoring/follow-ups", label: "Follow-ups" },
      ]
    : [{ href: "/mentoring/interventions", label: "Support Interventions" }];
  return (
    <div className="space-y-4">
      <MentoringNav links={links} />
      {children}
    </div>
  );
}
