import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { editDraftResult, editResultSchema } from "@/modules/academics";

export const PATCH = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/results/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  return ok(await editDraftResult(actor, id, parse(editResultSchema, await readJson(request))));
});
