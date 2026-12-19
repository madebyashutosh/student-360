import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { categoryUpdateSchema, updateCategory } from "@/modules/recognition";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/recognition/categories/[id]">) => {
  const actor = await requireActor();
  return ok(await updateCategory(actor, (await ctx.params).id, parse(categoryUpdateSchema, await readJson(request))));
});
