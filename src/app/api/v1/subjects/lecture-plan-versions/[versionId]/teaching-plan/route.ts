import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getTeachingPlan, saveTeachingPlan, saveTeachingPlanSchema } from "@/modules/subjects";

type Ctx = RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]/teaching-plan">;

export const GET = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await getTeachingPlan(actor, (await ctx.params).versionId));
});

export const PUT = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await saveTeachingPlan(actor, (await ctx.params).versionId, parse(saveTeachingPlanSchema, await readJson(request))));
});
