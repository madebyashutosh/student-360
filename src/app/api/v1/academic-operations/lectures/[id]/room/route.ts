import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { changeRoom, roomChangeSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/room">) => {
  const actor = await requireActor();
  return ok(await changeRoom(actor, (await ctx.params).id, parse(roomChangeSchema, await readJson(request))));
});
