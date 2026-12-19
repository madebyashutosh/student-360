import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getIntervention, interventionUpdateSchema, updateIntervention } from "@/modules/mentoring";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/mentoring/interventions/[id]">) => {
  const actor = await requireActor();
  return ok(await getIntervention(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/mentoring/interventions/[id]">) => {
  const actor = await requireActor();
  return ok(await updateIntervention(actor, (await ctx.params).id, parse(interventionUpdateSchema, await readJson(request))));
});
