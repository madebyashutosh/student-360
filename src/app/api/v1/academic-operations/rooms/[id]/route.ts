import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { roomSchema, saveRoom } from "@/modules/academic-operations";

export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/rooms/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await saveRoom(actor, parse(roomSchema, await readJson(request)), id));
});
