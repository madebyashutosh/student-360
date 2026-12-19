import { SectionTabs } from "@/components/shared/section-tabs";
import { canAccessModule, requireModulePage } from "@/modules/access";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function VerificationLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("verification", "VIEW");
  const showAuthorities = await canAccessModule(actor, "module-management", "VIEW");
  return (
    <div className="space-y-4">
      <SectionTabs
        label="Verification sections"
        tabs={[{ href: "/verification", label: "Overview", exact: true }, ...(showAuthorities ? [{ href: "/verification/authorities", label: "Authorities & rules" }] : [])]}
      />
      {children}
    </div>
  );
}
