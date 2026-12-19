import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getAchievementHistory } from "@/modules/events";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/achievements/[id]/history">) => {
  const actor = await requireActor();
  return ok(await getAchievementHistory(actor, (await ctx.params).id));
});
