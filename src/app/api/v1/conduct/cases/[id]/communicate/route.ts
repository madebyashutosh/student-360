import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { communicateDecision, communicateSchema } from "@/modules/conduct";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/cases/[id]/communicate">) => {
  const actor = await requireActor();
  return ok(await communicateDecision(actor, (await ctx.params).id, parse(communicateSchema, await readJson(request))));
});
