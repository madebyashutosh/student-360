import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listEligibleReviewers } from "@/modules/conduct";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/reviewers">) => {
  const actor = await requireActor();
  return ok(await listEligibleReviewers(actor, (await ctx.params).id));
});
