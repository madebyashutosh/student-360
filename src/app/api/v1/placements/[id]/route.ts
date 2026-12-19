import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { deletePlacement, getPlacement, placementUpdateSchema, updatePlacement } from "@/modules/placements";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/placements/[id]">) => {
  const actor = await requireActor();
  return ok(await getPlacement(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/placements/[id]">) => {
  const actor = await requireActor();
  return ok(await updatePlacement(actor, (await ctx.params).id, parse(placementUpdateSchema, await readJson(request))));
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/placements/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await deletePlacement(actor, id);
  return ok({ id });
});
