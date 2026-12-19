import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getParticipation, participationUpdateSchema, removeParticipation, updateParticipation } from "@/modules/events";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/participation/[id]">) => {
  const actor = await requireActor();
  return ok(await getParticipation(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/participation/[id]">) => {
  const actor = await requireActor();
  return ok(await updateParticipation(actor, (await ctx.params).id, parse(participationUpdateSchema, await readJson(request))));
});

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/participation/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await removeParticipation(actor, id);
  return ok({ id });
});
