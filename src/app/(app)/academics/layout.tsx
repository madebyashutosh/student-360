import { AcademicsNav } from "@/components/academics/academics-nav";
import { requireModulePage } from "@/modules/access";

// Runs before the streamed loading state so unauthorized requests get a real redirect.
export default async function AcademicsLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireModulePage("academics", "VIEW");
  const staff = actor.roles.some((r) => r !== "STUDENT");
  return (
    <div className="space-y-4">
      {staff && <AcademicsNav />}
      {children}
    </div>
  );
}
