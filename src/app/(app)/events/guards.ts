import { redirect } from "next/navigation";
import type { Actor } from "@/lib/permissions/types";
import { denyAccess, requireModulePage } from "@/modules/access";
import { getCapabilities, type EventsCapabilities } from "@/modules/events";

export type EventsPageContext = { actor: Actor; caps: EventsCapabilities };

/** Pages for staff: anyone who may browse records beyond their own. Students are sent to their own pages. */
export async function requireStaffPage(): Promise<EventsPageContext> {
  const actor = await requireModulePage("events", "VIEW");
  const caps = await getCapabilities(actor);
  if (caps.student) redirect("/events/my-achievements");
  if (!caps.read) return denyAccess();
  return { actor, caps };
}

export async function requireStudentPage(): Promise<EventsPageContext> {
  const actor = await requireModulePage("events", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.student) redirect("/events");
  return { actor, caps };
}

export const pick = (raw: Record<string, string | undefined>, keys: string[]) => Object.fromEntries(keys.map((k) => [k, raw[k]]).filter(([, v]) => v));

/** Pages shared by students and staff (event and achievement detail). */
export async function requireEventsPage(): Promise<EventsPageContext> {
  const actor = await requireModulePage("events", "VIEW");
  const caps = await getCapabilities(actor);
  if (!caps.student && !caps.read) return denyAccess();
  return { actor, caps };
}
