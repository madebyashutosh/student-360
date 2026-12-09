import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { convertExtraClass, convertExtraSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/convert">) => {
  const actor = await requireActor();
  return ok(await convertExtraClass(actor, (await ctx.params).id, parse(convertExtraSchema, await readJson(request))));
});
