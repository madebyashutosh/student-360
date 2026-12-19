import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { badgeUpdateSchema, updateBadge } from "@/modules/recognition";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/badges/[id]">) => {
  const actor = await requireActor();
  return ok(await updateBadge(actor, (await ctx.params).id, parse(badgeUpdateSchema, await readJson(request))));
});
