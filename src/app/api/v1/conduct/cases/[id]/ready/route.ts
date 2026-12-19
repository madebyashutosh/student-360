import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { markReadyForDecision } from "@/modules/conduct";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/ready">) => {
  const actor = await requireActor();
  return ok(await markReadyForDecision(actor, (await ctx.params).id));
});
