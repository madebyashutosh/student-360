import { handle, ok, parse, readJson } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { publishVersion, publishVersionSchema } from "@/modules/subjects";

export const POST = handle(async (request: Request, ctx: RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]/publish">) => {
  const actor = await requireActor();
  return ok(await publishVersion(actor, (await ctx.params).versionId, parse(publishVersionSchema, await readJson(request))));
});
