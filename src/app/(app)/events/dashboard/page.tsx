import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { requireRoleDashboard } from "@/modules/access";
import { getDashboard } from "@/modules/dashboard";

export const metadata: Metadata = { title: "Events dashboard · Student 360" };

export default async function Page() {
  const actor = await requireRoleDashboard("EVENTS_COORDINATOR");
  return <DashboardView data={await getDashboard(actor, "EVENTS_COORDINATOR")} />;
}
