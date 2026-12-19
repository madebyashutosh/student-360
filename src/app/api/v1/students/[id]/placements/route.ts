import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getStudentPlacements } from "@/modules/placements";

export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/students/[id]/placements">) => {
  const actor = await requireActor();
  return ok(await getStudentPlacements(actor, (await ctx.params).id));
});
