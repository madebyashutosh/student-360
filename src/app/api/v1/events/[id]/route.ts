import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { eventUpdateSchema, getEvent, updateEvent } from "@/modules/events";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/events/[id]">) => {
  const actor = await requireActor();
  return ok(await getEvent(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/events/[id]">) => {
  const actor = await requireActor();
  return ok(await updateEvent(actor, (await ctx.params).id, parse(eventUpdateSchema, await readJson(request))));
});
