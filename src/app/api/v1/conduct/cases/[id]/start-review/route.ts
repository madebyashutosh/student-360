import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { startReview } from "@/modules/conduct";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/start-review">) => {
  const actor = await requireActor();
  return ok(await startReview(actor, (await ctx.params).id));
});
