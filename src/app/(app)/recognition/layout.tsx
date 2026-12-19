import { SectionTabs } from "@/components/shared/section-tabs";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities } from "@/modules/recognition";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function RecognitionLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("recognition-conduct", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.read) return denyAccess();
  const tabs = caps.student
    ? [{ href: "/recognition/records", label: "My recognition" }]
    : [
        { href: "/recognition", label: "Overview", exact: true },
        { href: "/recognition/records", label: "Directory" },
        ...(caps.record ? [{ href: "/recognition/new", label: "Add recognition" }] : []),
        ...(caps.configure ? [{ href: "/recognition/settings", label: "Badges & categories" }] : []),
      ];
  return (
    <div className="space-y-4">
      <SectionTabs label="Recognition sections" tabs={tabs} />
      {children}
    </div>
  );
}
