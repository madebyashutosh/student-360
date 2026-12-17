import { handle, ok } from "@/lib/errors/http";
import { requireActor } from "@/lib/auth/session";
import { getSyllabusDetail } from "@/modules/academic-operations";

/** One section's topics and subtopics with the completion records behind them. */
export const GET = handle(async (_request: Request, ctx: RouteContext<"/api/v1/academic-operations/syllabus/[planId]">) => {
  const actor = await requireActor();
  return ok(await getSyllabusDetail(actor, (await ctx.params).planId));
});
