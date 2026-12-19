import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getRecordProvenance } from "@/modules/verification";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/students/[id]/governance">) => {
  const actor = await requireActor();
  return ok(await getRecordProvenance(actor, (await ctx.params).id));
});
