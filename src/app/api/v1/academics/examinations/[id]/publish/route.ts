import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { publishResults, publishSchema } from "@/modules/academics";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/academics/examinations/[id]/publish">) => {
  const actor = await requireActor();
  const { id } = await ctx.params;
  const { importId } = parse(publishSchema, await readJson(request));
  return ok(await publishResults(actor, id, { importId }));
});
