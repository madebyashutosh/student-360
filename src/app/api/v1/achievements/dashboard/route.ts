import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { dashboardFilterSchema, getEventsDashboard } from "@/modules/events";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getEventsDashboard(actor, parse(dashboardFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
