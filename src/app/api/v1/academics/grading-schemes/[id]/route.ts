import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { gradingSchemeSchema, saveGradingScheme } from "@/modules/academics";

export const PUT = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/grading-schemes/[id]">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  await saveGradingScheme(actor, parse(gradingSchemeSchema, await readJson(request)), id);
  return ok({ id });
});
