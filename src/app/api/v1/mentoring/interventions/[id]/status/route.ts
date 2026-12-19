import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { changeInterventionStatus, interventionStatusSchema } from "@/modules/mentoring";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/mentoring/interventions/[id]/status">) => {
  const actor = await requireActor();
  return ok(await changeInterventionStatus(actor, (await ctx.params).id, parse(interventionStatusSchema, await readJson(request))));
});
