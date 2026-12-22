import type { Metadata } from "next";
import { DashboardView } from "@/components/dashboard/dashboard-view";
import { requireRoleDashboard } from "@/modules/access";
import { getDashboard } from "@/modules/dashboard";

export const metadata: Metadata = { title: "Examination dashboard · Student 360" };

export default async function Page() {
  const actor = await requireRoleDashboard("EXAMINATION_STAFF");
  return <DashboardView data={await getDashboard(actor, "EXAMINATION_STAFF")} />;
}
