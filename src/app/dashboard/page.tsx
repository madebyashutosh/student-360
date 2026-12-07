import { redirect } from "next/navigation";
import { requirePageActor } from "@/modules/access";
import { homeForRoles } from "@/modules/access/shared";

export default async function DashboardRedirect() {
  const actor = await requirePageActor();
  redirect(homeForRoles(actor.roles));
}
