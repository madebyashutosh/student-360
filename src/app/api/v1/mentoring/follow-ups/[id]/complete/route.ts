import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { completeFollowUp, followUpCompleteSchema } from "@/modules/mentoring";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/mentoring/follow-ups/[id]/complete">) => {
  const actor = await requireActor();
  return ok(await completeFollowUp(actor, (await ctx.params).id, parse(followUpCompleteSchema, await readJson(request))));
});
