import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { removeThreshold } from "@/modules/attendance";

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/attendance/thresholds/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await removeThreshold(actor, id);
  return ok({ removed: true });
});
