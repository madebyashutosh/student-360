import { readDeletionConfirmation } from "@/lib/deletion";
import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { deletePlan, getPlan, updatePlan, updatePlanSchema } from "@/modules/academic-operations";

type Ctx = RouteContext<"/api/v1/academic-operations/plans/[id]">;

export const GET = handle(async (_request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await getPlan(actor, (await ctx.params).id));
});

export const PATCH = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  return ok(await updatePlan(actor, (await ctx.params).id, parse(updatePlanSchema, await readJson(request))));
});

export const DELETE = handle(async (request: Request, ctx: Ctx) => {
  const actor = await requireActor();
  await deletePlan(actor, (await ctx.params).id, await readDeletionConfirmation(request));
  return ok({ removed: true });
});
