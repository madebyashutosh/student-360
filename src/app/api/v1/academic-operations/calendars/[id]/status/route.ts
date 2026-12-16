import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { calendarStatusSchema, setCalendarStatus } from "@/modules/academic-operations";

export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]/status">) => {
  const actor = await requireActor();
  return ok(await setCalendarStatus(actor, (await ctx.params).id, parse(calendarStatusSchema, await readJson(request)).status));
});
