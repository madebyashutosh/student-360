import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { achievementUpdateSchema, getAchievement, updateAchievement } from "@/modules/events";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/achievements/[id]">) => {
  const actor = await requireActor();
  return ok(await getAchievement(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/achievements/[id]">) => {
  const actor = await requireActor();
  return ok(await updateAchievement(actor, (await ctx.params).id, parse(achievementUpdateSchema, await readJson(request))));
});
