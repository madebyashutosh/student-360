import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { categoryUpdateSchema, updateConductCategory } from "@/modules/conduct";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/conduct/categories/[id]">) => {
  const actor = await requireActor();
  return ok(await updateConductCategory(actor, (await ctx.params).id, parse(categoryUpdateSchema, await readJson(request))));
});
