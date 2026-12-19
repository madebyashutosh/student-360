import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPlacementHistory } from "@/modules/placements";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/placements/[id]/history">) => {
  const actor = await requireActor();
  return ok(await getPlacementHistory(actor, (await ctx.params).id));
});
