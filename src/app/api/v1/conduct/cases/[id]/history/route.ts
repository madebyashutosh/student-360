import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getCaseHistory } from "@/modules/conduct";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/history">) => {
  const actor = await requireActor();
  return ok(await getCaseHistory(actor, (await ctx.params).id));
});
