import { handle, ok, parse } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { dashboardFilterSchema, getMentoringDashboard } from "@/modules/mentoring";

export const GET = handle(async (request: Request) => {
  const actor = await requireActor();
  return ok(await getMentoringDashboard(actor, parse(dashboardFilterSchema, Object.fromEntries(new URL(request.url).searchParams))));
});
