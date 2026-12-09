import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getCalendar } from "@/modules/academic-operations";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/calendars/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getCalendar(actor, id));
});
