import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { markNotConducted, notConductedSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/not-conducted">) => {
  const actor = await requireActor();
  return ok(await markNotConducted(actor, (await ctx.params).id, parse(notConductedSchema, await readJson(request))));
});
