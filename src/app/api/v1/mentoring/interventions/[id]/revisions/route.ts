import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { listRevisions } from "@/modules/mentoring";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/mentoring/interventions/[id]/revisions">) => {
  const actor = await requireActor();
  return ok(await listRevisions(actor, "INTERVENTION", (await ctx.params).id));
});
