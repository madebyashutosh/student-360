import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { assignReviewer, assignSchema } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/assign">) => {
  const actor = await requireActor();
  return ok(await assignReviewer(actor, (await ctx.params).id, parse(assignSchema, await readJson(request))));
});
