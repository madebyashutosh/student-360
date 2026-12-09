import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSessionDetail } from "@/modules/attendance";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/attendance/sessions/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await getSessionDetail(actor, id));
});
