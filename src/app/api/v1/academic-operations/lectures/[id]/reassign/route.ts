import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { reassignFaculty, reassignSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/reassign">) => {
  const actor = await requireActor();
  return ok(await reassignFaculty(actor, (await ctx.params).id, parse(reassignSchema, await readJson(request))));
});
