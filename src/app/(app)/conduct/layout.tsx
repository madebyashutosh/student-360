import { SectionTabs } from "@/components/shared/section-tabs";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities } from "@/modules/conduct";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function ConductLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("conduct", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.student && !caps.cases) return denyAccess();
  const tabs = caps.student
    ? [{ href: "/conduct/my-cases", label: "Matters shared with me" }]
    : [
        ...(caps.statistics ? [{ href: "/conduct", label: "Overview", exact: true }] : []),
        { href: "/conduct/cases", label: caps.read ? "Confidential cases" : "My cases" },
        ...(caps.report ? [{ href: "/conduct/new", label: "Report incident" }] : []),
        ...(caps.configure ? [{ href: "/conduct/settings", label: "Incident categories" }] : []),
      ];
  return (
    <div className="space-y-4">
      <SectionTabs label="Conduct sections" tabs={tabs} />
      {children}
    </div>
  );
}
