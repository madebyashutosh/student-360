import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { cancelFollowUp, followUpCancelSchema } from "@/modules/mentoring";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/mentoring/follow-ups/[id]/cancel">) => {
  const actor = await requireActor();
  const { reason } = parse(followUpCancelSchema, await readJson(request));
  return ok(await cancelFollowUp(actor, (await ctx.params).id, reason));
});
