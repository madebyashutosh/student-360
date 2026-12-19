import { redirect } from "next/navigation";
import type { Actor } from "@/lib/permissions/types";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities, type PlacementCapabilities } from "@/modules/placements";

export type PlacementPageContext = { actor: Actor; caps: PlacementCapabilities };

/** Pages for anyone who may read placement records (staff, HoD / Dean and students for their own). */
export async function requirePlacementsPage(): Promise<PlacementPageContext> {
  const actor = await requireModulePage("placements", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.read) return denyAccess();
  return { actor, caps };
}

/** Institution-level pages. Students are sent to their own records. */
export async function requireOverviewPage(): Promise<PlacementPageContext> {
  const ctx = await requirePlacementsPage();
  if (ctx.caps.student) redirect("/placements/records");
  return ctx;
}

export async function requireRecordPage(): Promise<PlacementPageContext> {
  const ctx = await requirePlacementsPage();
  if (!ctx.caps.record) return denyAccess();
  return ctx;
}
