import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { discardDraft } from "@/modules/academic-operations";

export const DELETE = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/generation/[id]">) => {
  const actor = await requireActor();
  await discardDraft(actor, (await ctx.params).id);
  return ok({ discarded: true });
});
