import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { decisionSchema, recordDecision } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/decision">) => {
  const actor = await requireActor();
  return ok(await recordDecision(actor, (await ctx.params).id, parse(decisionSchema, await readJson(request))), { status: 201 });
});
