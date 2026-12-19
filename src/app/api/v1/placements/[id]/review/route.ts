import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { reviewPlacement, reviewSchema } from "@/modules/placements";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/placements/[id]/review">) => {
  const actor = await requireActor();
  return ok(await reviewPlacement(actor, (await ctx.params).id, parse(reviewSchema, await readJson(request))));
});
