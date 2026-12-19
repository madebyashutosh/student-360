import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { reviewAchievement, reviewSchema } from "@/modules/events";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/achievements/[id]/review">) => {
  const actor = await requireActor();
  return ok(await reviewAchievement(actor, (await ctx.params).id, parse(reviewSchema, await readJson(request))));
});
