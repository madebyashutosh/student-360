import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { archiveSubject } from "@/modules/subjects";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/archive">) => {
  const actor = await requireActor();
  return ok(await archiveSubject(actor, (await ctx.params).id));
});
