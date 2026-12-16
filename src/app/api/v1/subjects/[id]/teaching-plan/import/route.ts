import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { importTeachingPlan, importTeachingPlanSchema } from "@/modules/subjects";

/** Saves a previewed teaching plan as a draft. Only a tree without validation issues is accepted. */
export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/teaching-plan/import">) => {
  const actor = await requireActor();
  return ok(await importTeachingPlan(actor, (await ctx.params).id, parse(importTeachingPlanSchema, await readJson(request))), { status: 201 });
});
