import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getPlanClassOptions } from "@/modules/academic-operations";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/class-options">) => {
  const actor = await requireActor();
  return ok(await getPlanClassOptions(actor, (await ctx.params).id));
});
