import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { publishDraft } from "@/modules/academic-operations";

export const POST = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/generation/[id]/publish">) => {
  const actor = await requireActor();
  return ok(await publishDraft(actor, (await ctx.params).id));
});
