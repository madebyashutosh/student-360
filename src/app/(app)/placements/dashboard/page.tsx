import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { requireRoleDashboard } from "@/modules/access";
import { getDashboard } from "@/modules/dashboard";

export const metadata: Metadata = { title: "Placement dashboard · Student 360" };

export default async function Page() {
  const actor = await requireRoleDashboard("PLACEMENT_STAFF");
  return <DashboardView data={await getDashboard(actor, "PLACEMENT_STAFF")} />;
}
