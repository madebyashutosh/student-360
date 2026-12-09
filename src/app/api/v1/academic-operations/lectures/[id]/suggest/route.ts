import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { suggestSlot } from "@/modules/academic-operations";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/suggest">) => {
  const actor = await requireActor();
  return ok(await suggestSlot(actor, (await ctx.params).id));
});
