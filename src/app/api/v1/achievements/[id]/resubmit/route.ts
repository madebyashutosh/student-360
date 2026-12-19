import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { resubmitAchievement } from "@/modules/events";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/achievements/[id]/resubmit">) => {
  const actor = await requireActor();
  return ok(await resubmitAchievement(actor, (await ctx.params).id));
});
