import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { restoreSubject } from "@/modules/subjects";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/subjects/[id]/restore">) => {
  const actor = await requireActor();
  return ok(await restoreSubject(actor, (await ctx.params).id));
});
