import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSectionTeaching } from "@/modules/academic-operations";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/plans/[id]/teaching">) => {
  const actor = await requireActor();
  return ok(await getSectionTeaching(actor, (await ctx.params).id));
});
