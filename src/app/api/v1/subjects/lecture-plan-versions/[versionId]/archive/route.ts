import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { archiveVersion } from "@/modules/subjects";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/lecture-plan-versions/[versionId]/archive">) => {
  const actor = await requireActor();
  return ok(await archiveVersion(actor, (await ctx.params).versionId));
});
