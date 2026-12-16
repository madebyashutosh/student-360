import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { restoreLecture, restoreSchema } from "@/modules/academic-operations";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academic-operations/lectures/[id]/restore">) => {
  const actor = await requireActor();
  return ok(await restoreLecture(actor, (await ctx.params).id, parse(restoreSchema, await readJson(request))));
});
