import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { cancelEvent, eventCancelSchema } from "@/modules/events";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/events/[id]/cancel">) => {
  const actor = await requireActor();
  return ok(await cancelEvent(actor, (await ctx.params).id, parse(eventCancelSchema, await readJson(request)).reason));
});
